# Python

## Structure

The tree shows a network service. Leave out what the application does not have:
[project-structure.md](../common/project-structure.md).

```text
pyproject.toml
src/
  shop/
    main.py
    controller/
      payment/
        payment_controller.py
    service/
      payment/
        payment_manager.py            operation owner
        payment_service.py
        method/
          card_payment_service.py
    model/
      payment/
        payment.py
      api/
        incoming/
        outgoing/
    repository/
    api/
    annotation/
      restricted_resource.py
    constant/
      error_code.py
    exception/
    config/
    factory/
    component/
    util/
tests/
  service/
    payment/
      test_payment_manager.py
  integration/
```

Use the `src` layout so that tests run against the installed package.
FastAPI: a router is a controller. Django: keep `views.py`, `models.py` and `migrations/` where the
framework needs them, and put owners into `service/`.

Boundaries: `import-linter` contracts.

## Operation owner

Mark the protected method with a decorator on the protocol. Name the owner as a string: importing the owner
here would create an import cycle.

```python
# src/shop/annotation/restricted_resource.py
from collections.abc import Callable
from typing import ParamSpec, TypeVar

P = ParamSpec("P")
R = TypeVar("R")

def restricted_resource(*, owners: list[str]) -> Callable[[Callable[P, R]], Callable[P, R]]:
    """Only the named classes may call the method. The build enforces it."""

    def mark(method: Callable[P, R]) -> Callable[P, R]:
        setattr(method, "__owners__", tuple(owners))
        return method

    return mark
```

```python
# src/shop/service/payment/payment_service.py
from typing import Protocol

from shop.annotation.restricted_resource import restricted_resource
from shop.model.order.order import Order
from shop.model.payment.payment import PaymentAttempt, PaymentMethod, PaymentOutcome

class PaymentService(Protocol):
    @restricted_resource(owners=["PaymentManager"])
    def charge_payment(self, attempt: PaymentAttempt, order: Order, method: PaymentMethod) -> PaymentOutcome: ...
```

```python
# src/shop/service/payment/payment_manager.py
from collections.abc import Mapping
from dataclasses import dataclass

from shop.constant.error_code import ErrorCode
from shop.exception.application_error import ApplicationError
from shop.model.api.incoming.payment.pay_request import PayRequest
from shop.model.payment.payment import PaymentMethodType, PaymentOutcome
from shop.model.user.user import User
from shop.repository.order.order_repository import OrderRepository
from shop.repository.payment.payment_method_repository import PaymentMethodRepository
from shop.repository.seller.seller_repository import SellerRepository
from shop.service.payment.payment_service import PaymentService

@dataclass(frozen=True, slots=True, kw_only=True)
class PaymentManager:
    orders: OrderRepository
    methods: PaymentMethodRepository
    sellers: SellerRepository
    services: Mapping[PaymentMethodType, PaymentService]

    def pay(self, user: User, request: PayRequest) -> PaymentOutcome:
        order = self.orders.require_payable(user.id, request.order_id)
        method = self.methods.require_owned_by(user.id, request.method_id)

        self._require_active_seller(order.seller_id)

        attempt = self.orders.reserve_payment(order.id, method.type)
        outcome = self.services[method.type].charge_payment(attempt, order, method)

        return self.orders.finish_payment(user, attempt, outcome)

    def _require_active_seller(self, seller_id: str) -> None:
        if self.sellers.get(seller_id).is_blocked:
            raise ApplicationError(ErrorCode.SELLER_BLOCKED)
```

`finish_payment` stores the outcome and the audit entry in one transaction and releases the order when the
payment was declined. When `charge_payment` fails without an answer, nothing is released: the reservation stays, and
`UnfinishedPaymentJob` asks the provider and calls `PaymentManager.settle`.

## Code

- Declare `PaymentService` as the base of each implementation: `class CardPaymentService(PaymentService)`.
- Use frozen dataclasses for domain models, pydantic models for incoming and outgoing data, `StrEnum` for
  codes and states.
- Annotate every function. A parameter without a type hides its calls from the owner check.
- Do not use `getattr` with the name of a protected method.
- Do not run blocking calls in `async` functions. Use an async client or `asyncio.to_thread`.
- Set timeouts with `asyncio.timeout`.
- Check with mypy `strict` or pyright `strict`, and Ruff. Format with Ruff.

## Security

- Input: pydantic models with `extra="forbid"` and `strict` where possible.
- SQL: parameters of the driver or SQLAlchemy expressions. No f-strings in queries.
- Secrets: `hmac.compare_digest`, `secrets.token_urlsafe`. Use `SecretStr` in settings.
- Commands: `subprocess.run([...])` without `shell=True`.
- Do not load `pickle`, `yaml.load` without a safe loader, or `eval` on foreign data. XML: `defusedxml`.
- Files: `Path.resolve()` and `is_relative_to(root)`. Regular expressions from outside: `google-re2`.
- Time: `time.monotonic()` for durations.

## Tests

pytest, Hypothesis with `RuleBasedStateMachine` for sequences, Atheris for fuzzing. Temporary files: `tmp_path`.
Unit tests in `tests/<role>/<use case>/`, fixtures in `tests/fixture/`.

### Guarantee test

```python
@pytest.mark.parametrize("payment_type", list(PaymentMethodType))
def test_blocked_seller_cannot_receive_payment(shop: Shop, payment_type: PaymentMethodType) -> None:
    seller = shop.create_seller()
    order = shop.create_unpaid_order(seller)
    method = shop.buyer.add_payment_method(payment_type, order.amount)

    shop.block(seller)

    result = shop.buyer.pay(order.id, method.id)

    assert result.code == ErrorCode.SELLER_BLOCKED
    assert shop.gateway.charges(order.id) == []
    assert shop.is_unpaid(order.id)
```

Evidence: `tests/integration/functional/payment/test_blocked_seller.py#test_blocked_seller_cannot_receive_payment`

## Integration tests

Package: `testcontainers` 4 or later, with the extra `postgres` for a single database.

| Template | Destination |
| --- | --- |
| [Session fixture](../../assets/integration-tests/python/conftest.py.template) | `tests/integration/conftest.py` |
| [Readiness test](../../assets/integration-tests/python/test_application_readiness.py.template) | `tests/integration/functional/test_application_readiness.py` |

Run with `pytest tests/integration/functional`. For load use Locust or k6. For a single database use
`PostgresContainer`.

## Build

Use the [Makefile](../../assets/build/Makefile.python.template). Python has no compiler that would stop a
bypass, so `make build` is the build. Use it locally, in the Dockerfile and in CI.

## Dependencies

- `uv.lock` with `uv sync --locked`. Set `exclude-newer` for the cooldown. Prefer wheels: `--no-build`.
- Pin the Python version in `.python-version`.
