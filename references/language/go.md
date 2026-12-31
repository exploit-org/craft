# Go

## Structure

The tree shows a network service. Leave out what the application does not have:
[project-structure.md](../common/project-structure.md).

```text
cmd/
  shop/
    main.go
internal/
  controller/
    payment/
      payment_controller.go
  service/
    payment/
      payment_manager.go              operation owner
      payment_service.go
      card_payment_service.go
      payment_manager_test.go
  model/
    payment/
  repository/
    order/
  api/
    stripe/
  constant/
    payment/
  config/
  component/
  util/
```

- Tests are in the package of the code.
- The package name is the use case. When one file imports two packages with that name, alias them by
  role: `paymentservice "acme/shop/internal/service/payment"`.
- Replace the general `exception` role with error values in the package that returns them. Keep the
  codes in `constant`.

Boundaries: `internal/` and unexported names.

## Operation owner

Mark the protected method with the directive `//security:owner`. gofmt keeps it, and documentation tools
do not print it.

```go
// internal/service/payment/payment_service.go
package payment

import (
	"context"

	"acme/shop/internal/model/order"
	"acme/shop/internal/model/payment"
)

// PaymentService carries out a payment with one kind of payment method.
type PaymentService interface {
	// ChargePayment charges a reserved attempt.
	//
	//security:owner PaymentManager
	ChargePayment(ctx context.Context, attempt payment.Attempt, order order.Order, method payment.Method) (payment.Outcome, error)
}
```

```go
// internal/service/payment/payment_manager.go
package payment

import (
	"context"
	"errors"
	"fmt"

	"acme/shop/internal/model/api/incoming"
	"acme/shop/internal/model/payment"
	"acme/shop/internal/model/user"
)

// ErrSellerBlocked is returned when the recipient may not receive payments.
var ErrSellerBlocked = errors.New("seller is blocked")

// PaymentManager owns the payment operation. Every entrance calls Pay.
type PaymentManager struct {
	orders   OrderRepository
	methods  MethodRepository
	sellers  SellerRepository
	services map[payment.MethodType]PaymentService
}

// Pay charges an order of the user with one of the user's payment methods.
func (m *PaymentManager) Pay(ctx context.Context, user user.User, request incoming.PayRequest) (payment.Outcome, error) {
	order, err := m.orders.RequirePayable(ctx, user.ID, request.OrderID)
	if err != nil {
		return payment.Outcome{}, fmt.Errorf("load order: %w", err)
	}

	method, err := m.methods.RequireOwnedBy(ctx, user.ID, request.MethodID)
	if err != nil {
		return payment.Outcome{}, fmt.Errorf("load payment method: %w", err)
	}

	if err := m.requireActiveSeller(ctx, order.SellerID); err != nil {
		return payment.Outcome{}, err
	}

	attempt, err := m.orders.ReservePayment(ctx, order.ID, method.Type)
	if err != nil {
		return payment.Outcome{}, fmt.Errorf("reserve payment: %w", err)
	}

	outcome, err := m.services[method.Type].ChargePayment(ctx, attempt, order, method)
	if err != nil {
		return payment.Outcome{}, fmt.Errorf("charge payment, result unknown: %w", err)
	}

	return m.orders.FinishPayment(ctx, user, attempt, outcome)
}

func (m *PaymentManager) requireActiveSeller(ctx context.Context, sellerID string) error {
	seller, err := m.sellers.Get(ctx, sellerID)
	if err != nil {
		return fmt.Errorf("load seller: %w", err)
	}

	if seller.IsBlocked {
		return ErrSellerBlocked
	}

	return nil
}
```

`FinishPayment` stores the outcome and the audit entry in one transaction and releases the order when the
payment was declined. When `ChargePayment` fails without an answer, nothing is released: the reservation stays, and
`UnfinishedPaymentJob` asks the provider and calls `PaymentManager.Settle`.

## Code

- Declare interfaces where they are used, with the methods that are used.
- Pass `context.Context` first and respect its deadline.
- Wrap errors with `%w`. Compare with `errors.Is` and `errors.As`.
- Keep implementations unexported and return them from constructors.
- Every goroutine has an owner that waits for it. Use `errgroup`.
- Do not take a protected method as a value.
- Run `go vet` and staticcheck. Format with gofmt.

## Security

- Input: decode with `DisallowUnknownFields` and `http.MaxBytesReader`, then validate.
- SQL: placeholders. Secrets: `subtle.ConstantTimeCompare`, `crypto/rand`.
- Commands: `exec.CommandContext` with arguments. Files: `os.Root` or `filepath.IsLocal`.
- Set every timeout of `http.Server` and `http.Client`. The defaults have none.
- HTML: `html/template`, not `text/template`. `regexp` is linear and safe for foreign patterns of bounded size.
- Durations from `time.Since` use the monotonic clock.

## Tests

`testing`, rapid with `T.Repeat` for sequences, `go test -fuzz`. Temporary files: `t.TempDir()`. Always run
with `-race`. Unit tests next to the code.

### Guarantee test

```go
func TestBlockedSellerCannotReceivePayment(t *testing.T) {
	for _, methodType := range payment.MethodTypes() {
		t.Run(string(methodType), func(t *testing.T) {
			shop := newShop(t)
			seller := shop.createSeller()
			order := shop.createUnpaidOrder(seller)
			method := shop.buyer.addPaymentMethod(methodType, order.Amount)

			shop.block(seller)

			_, err := shop.buyer.pay(order.ID, method.ID)

			assertErrorIs(t, err, ErrSellerBlocked)
			assertNoChargeAttempted(t, shop, order.ID)
			assertUnpaid(t, shop, order.ID)
		})
	}
}
```

Evidence: `integration/functional/payment_test.go#TestBlockedSellerCannotReceivePayment`

## Integration tests

Modules: `github.com/testcontainers/testcontainers-go/modules/compose`, for a single database
`.../modules/postgres`. The current Compose module requires Go 1.26.

| Template | Destination |
| --- | --- |
| [Environment](../../assets/integration-tests/go/environment.go.template) | `integration/environment/environment.go` |
| [Readiness test](../../assets/integration-tests/go/main_test.go.template) | `integration/functional/main_test.go`, `@MODULE@` is the module path |

The Compose file is in `integration/docker`, the suites in `integration/functional` and `integration/load` with
the build tag `integration`. Run with `go test -tags integration ./integration/functional/...`. For load use
k6 or vegeta. For a single database use `postgres.Run`.

## Build

Use the [Makefile](../../assets/build/Makefile.go.template). Build with `make build` locally, in the Dockerfile
and in CI.

## Dependencies

- Commit `go.sum`. Build with `-mod=readonly`. Run `govulncheck`.
- Pin the toolchain in `go.mod`. Set the cooldown in Renovate.
