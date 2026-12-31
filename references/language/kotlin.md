# Kotlin

## Structure

The tree shows a network service. Leave out what the application does not have:
[project-structure.md](../common/project-structure.md).

As in [java.md](java.md), under `src/main/kotlin`. Follow these differences:

- Small related declarations, such as a sealed hierarchy, share one file named after the hierarchy.
- Name a file of extension functions after its purpose. Do not use `Utils.kt`.
- Limit helpers of a file with `private`, helpers of a Gradle module with `internal`.

Boundaries: `private` in a file, `internal` in a Gradle module.

## Operation owner

```kotlin
// src/main/kotlin/org/acme/shop/annotation/RestrictedResource.kt
package org.acme.shop.annotation

import kotlin.reflect.KClass

@MustBeDocumented
@Target(AnnotationTarget.FUNCTION)
@Retention(AnnotationRetention.RUNTIME)
annotation class RestrictedResource(vararg val owners: KClass<*>)
```

```kotlin
// src/main/kotlin/org/acme/shop/service/payment/PaymentService.kt
package org.acme.shop.service.payment

import org.acme.shop.annotation.RestrictedResource
import org.acme.shop.model.order.Order
import org.acme.shop.model.payment.PaymentAttempt
import org.acme.shop.model.payment.PaymentMethod
import org.acme.shop.model.payment.PaymentMethodType
import org.acme.shop.model.payment.PaymentOutcome

interface PaymentService {
    val type: PaymentMethodType

    @RestrictedResource(PaymentManager::class)
    suspend fun chargePayment(attempt: PaymentAttempt, order: Order, method: PaymentMethod): PaymentOutcome
}
```

```kotlin
// src/main/kotlin/org/acme/shop/service/payment/PaymentManager.kt
package org.acme.shop.service.payment

import org.acme.shop.constant.ErrorCode
import org.acme.shop.exception.ApplicationException
import org.acme.shop.model.api.incoming.payment.PayRequest
import org.acme.shop.model.payment.PaymentOutcome
import org.acme.shop.model.user.User
import org.acme.shop.repository.order.OrderRepository
import org.acme.shop.repository.payment.PaymentMethodRepository
import org.acme.shop.repository.seller.SellerRepository

class PaymentManager(
    private val orders: OrderRepository,
    private val methods: PaymentMethodRepository,
    private val sellers: SellerRepository,
    services: List<PaymentService>,
) {
    private val services = services.associateBy(PaymentService::type)

    suspend fun pay(user: User, request: PayRequest): PaymentOutcome {
        val order = orders.requirePayable(user.id, request.orderId)
        val method = methods.requireOwnedBy(user.id, request.methodId)

        requireActiveSeller(order.sellerId)

        val attempt = orders.reservePayment(order.id, method.type)
        val outcome = services.getValue(method.type).chargePayment(attempt, order, method)

        return orders.finishPayment(user, attempt, outcome)
    }

    private suspend fun requireActiveSeller(sellerId: String) {
        if (sellers.get(sellerId).isBlocked)
            throw ApplicationException(ErrorCode.SELLER_BLOCKED)
    }
}
```

`finishPayment` stores the outcome and the audit entry in one transaction and releases the order when the
payment was declined. When `chargePayment` fails without an answer, nothing is released: the reservation stays, and
`UnfinishedPaymentJob` asks the provider and calls `PaymentManager.settle`.

## Code

- Model alternatives as sealed interfaces and use `when` without `else`.
- Do not use `!!`. Use `requireNotNull` with a message, or handle the absence.
- Use value classes for identifiers that must not be confused: `OrderId`, `SellerId`.
- Rethrow `CancellationException`. Do not catch it with `runCatching` in suspending code.
- Run work in a scope that ends with the request or the application. Do not use `GlobalScope`.
- Prefer expressions with one level. Keep `?.` together at the start of a continued line.
- Choose `try/catch` or `runCatching` by readability.
- Set `allWarningsAsErrors`. Use detekt and ktlint.

## Security

As in [java.md](java.md). Do not print data classes that hold secrets: override `toString`.

## Tests

JUnit 5 or Kotest, Kotest property testing or jqwik, Jazzer. Locations as in [java.md](java.md) with `kotlin`
source folders. Test suspending code with `runTest`.

### Guarantee test

Use the Java form with backticks for names:
``fun `blocked seller cannot receive payment`(type: PaymentMethodType)``.
Evidence uses the name without backticks.

## Integration tests

Use the templates and Gradle modules of [java.md](java.md) with the Kotlin plugin of the project.

## Build

Apply [craft.gradle](../../assets/build/craft.gradle). It covers Kotlin compile tasks.
The rest is as in [java.md](java.md).

## Dependencies

As in [java.md](java.md). Align the Kotlin, coroutines and serialization versions through their BOMs.
