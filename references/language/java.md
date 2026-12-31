# Java

## Structure

The tree shows a network service. Leave out what the application does not have:
[project-structure.md](../common/project-structure.md).

Base package `{ID}.{project}`: `{ID}` is the organization identifier, `{project}` one lowercase word.

```text
src/main/java/org/acme/shop/
  Application.java
  controller/
    payment/
      PaymentController.java
  service/
    payment/
      PaymentManager.java             operation owner
      PaymentService.java
      method/
        CardPaymentService.java
        BalancePaymentService.java
  model/
    payment/
      Payment.java
    api/
      incoming/
        payment/
          PayRequest.java
      outgoing/
        payment/
          ReceiptResponse.java
  repository/
  api/
  annotation/
    RestrictedResource.java
  constant/
    ErrorCode.java
    payment/
      PaymentLimits.java
  exception/
  config/
  factory/
  component/
  util/
src/test/java/org/acme/shop/...
src/testFixtures/java/org/acme/shop/...
```

Boundaries: package-private types inside a package, Gradle modules or Spring Modulith between modules,
ArchUnit for rules between packages.

## Operation owner

Mark the protected method with an annotation. The owner is a class reference: the compiler checks that it
exists, and the IDE renames it.

```java
// src/main/java/org/acme/shop/annotation/RestrictedResource.java
package org.acme.shop.annotation;

import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

@Documented
@Retention(RetentionPolicy.RUNTIME)
@Target(ElementType.METHOD)
public @interface RestrictedResource {
    Class<?>[] owners();
}
```

```java
// src/main/java/org/acme/shop/service/payment/PaymentService.java
package org.acme.shop.service.payment;

import org.acme.shop.annotation.RestrictedResource;
import org.acme.shop.model.order.Order;
import org.acme.shop.model.payment.PaymentAttempt;
import org.acme.shop.model.payment.PaymentMethod;
import org.acme.shop.model.payment.PaymentMethodType;
import org.acme.shop.model.payment.PaymentOutcome;

public interface PaymentService {
    PaymentMethodType type();

    @RestrictedResource(owners = PaymentManager.class)
    PaymentOutcome chargePayment(PaymentAttempt attempt, Order order, PaymentMethod method);
}
```

```java
// src/main/java/org/acme/shop/service/payment/PaymentManager.java
package org.acme.shop.service.payment;

import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.acme.shop.constant.ErrorCode;
import org.acme.shop.exception.ApplicationException;
import org.acme.shop.model.api.incoming.payment.PayRequest;
import org.acme.shop.model.payment.PaymentMethodType;
import org.acme.shop.model.payment.PaymentOutcome;
import org.acme.shop.model.user.User;
import org.acme.shop.repository.order.OrderRepository;
import org.acme.shop.repository.payment.PaymentMethodRepository;
import org.acme.shop.repository.seller.SellerRepository;

public final class PaymentManager {
    private final OrderRepository orders;
    private final PaymentMethodRepository methods;
    private final SellerRepository sellers;
    private final Map<PaymentMethodType, PaymentService> services;

    public PaymentManager(
            OrderRepository orders,
            PaymentMethodRepository methods,
            SellerRepository sellers,
            List<PaymentService> services
    ) {
        this.orders = orders;
        this.methods = methods;
        this.sellers = sellers;
        this.services = services.stream()
                .collect(Collectors.toUnmodifiableMap(PaymentService::type, Function.identity()));
    }

    public PaymentOutcome pay(User user, PayRequest request) {
        var order = orders.requirePayable(user.id(), request.orderId());
        var method = methods.requireOwnedBy(user.id(), request.methodId());

        requireActiveSeller(order.sellerId());

        var attempt = orders.reservePayment(order.id(), method.type());
        var outcome = services.get(method.type()).chargePayment(attempt, order, method);

        return orders.finishPayment(user, attempt, outcome);
    }

    private void requireActiveSeller(String sellerId) {
        if (sellers.get(sellerId).isBlocked())
            throw new ApplicationException(ErrorCode.SELLER_BLOCKED);
    }
}
```

`finishPayment` stores the outcome and the audit entry in one transaction and releases the order when the
payment was declined. When `chargePayment` fails without an answer, nothing is released: the reservation stays, and
`UnfinishedPaymentJob` asks the provider and calls `PaymentManager.settle`.

## Code

- Model immutable data as records. Model closed alternatives as sealed interfaces and use an exhaustive
  `switch`.
- Inject through the constructor. Do not inject into fields.
- Return `Optional` for an absent value. Do not accept it as a parameter.
- Use `@ConfigurationProperties` or an equivalent record for configuration.
- Make stateless operations static and close the constructor of a utility class. Accept collection
  interfaces when the concrete type is not required by the contract.
- Omit braces for one statement when `else` binding and readability remain unambiguous.
- Use a method reference for a simple call. Move a longer lambda into a named method.
- Keep the first selector of a chain with its receiver. Start each following selector on a new line:

  ```java
  var request = builder.withName(name)
          .withTimeout(timeout)
          .build();
  ```

- Compile with `-Xlint:all -Werror` and Error Prone. Format with Spotless.

## Security

- Input: Bean Validation on records in `model/api/incoming`. SQL: `PreparedStatement` or bound parameters.
- Secrets: `MessageDigest.isEqual`, `SecureRandom`. Prefer `byte[]` or `char[]` and clear them.
- XML: `disallow-doctype-decl`, `FEATURE_SECURE_PROCESSING`, empty `ACCESS_EXTERNAL_DTD` and
  `ACCESS_EXTERNAL_SCHEMA`.
- Files: `toRealPath()` before and after resolution. Regular expressions from outside: RE2/J.
- Do not deserialize with `ObjectInputStream`. Do not enable default typing in Jackson.
- Time: `System.nanoTime()` for durations. Stop work with interruption and check what ignores it.

## Tests

JUnit 5, jqwik for properties and stateful sequences, Jazzer for fuzzing. Temporary files: `@TempDir`.

```text
<application-module>/
  src/main/<language>/...
  src/test/<language>/...
  src/testFixtures/<language>/...

integration-tests/
  build.gradle
  docker/
  src/testFixtures/<language>/...
  src/testFixtures/resources/...
  src/test/<language>/...
  functional/
    build.gradle
    src/test/<language>/...
    src/test/resources/...
  load/
    build.gradle
    src/test/<language>/...
    src/test/resources/...
```

The parent module owns shared environments, clients, factories, inputs and
their unit tests. Both suites consume its fixtures instead of copying them.
Connect application-module fixtures separately when required. Production
modules must not depend on integration tests or their fixtures.

Register the modules in `settings.gradle`:

```groovy
include 'integration-tests'
include 'integration-tests:functional'
include 'integration-tests:load'
```

The parent uses `java-test-fixtures`. Export consumer-facing fixture
dependencies with `testFixturesApi`. Keep internal dependencies in
`testFixturesImplementation`. Use the project's language plugin, test
framework, aligned versions and toolchain.

Each suite consumes the shared fixtures:

```groovy
dependencies {
    testImplementation testFixtures(project(':integration-tests'))
}

test {
    useJUnitPlatform()
}
```

See [integration-test-template.md](../common/integration-test-environment.md) for complete
Testcontainers, JUnit, Compose and macOS Colima examples.

The parent module owns shared environments, clients and fixtures. Consume them with
`testImplementation testFixtures(project(':integration-tests'))`.

### Guarantee test

```java
@ParameterizedTest
@EnumSource(PaymentMethodType.class)
void blockedSellerCannotReceivePayment(PaymentMethodType type) {
    var seller = shop.createSeller();
    var order = shop.createUnpaidOrder(seller);
    var method = buyer.addPaymentMethod(type, order.amount());

    shop.block(seller);

    var result = buyer.pay(order.id(), method.id());

    assertRejected(result, SELLER_BLOCKED);
    assertNoChargeAttempted(order.id());
    assertUnpaid(order.id());
}
```

Evidence: `integration-tests/functional/src/test/java/org/acme/shop/functional/payment/BlockedSellerTest.java#blockedSellerCannotReceivePayment`

## Integration tests

| Template | Project destination |
| --- | --- |
| [Fixture build script](../../assets/integration-tests/java/fixtures.build.gradle.template) | `integration-tests/build.gradle` |
| [Suite build script](../../assets/integration-tests/java/suite.build.gradle.template) | `build.gradle` in each of `functional` and `load` |
| [Container test harness](../../assets/integration-tests/java/container-tests.gradle) | `integration-tests/gradle/container-tests.gradle` |
| [docker-compose.yml.template](../../assets/integration-tests/docker-compose.yml.template) | `integration-tests/docker/docker-compose.yml` |
| [IntegrationTestConstants.java.template](../../assets/integration-tests/java/IntegrationTestConstants.java.template) | `integration-tests/src/testFixtures/java/<package>/constant/IntegrationTestConstants.java` |
| [IntegrationEnvironmentFactory.java.template](../../assets/integration-tests/java/IntegrationEnvironmentFactory.java.template) | `integration-tests/src/testFixtures/java/<package>/factory/IntegrationEnvironmentFactory.java` |
| [ApplicationReadinessTest.java.template](../../assets/integration-tests/java/ApplicationReadinessTest.java.template) | `integration-tests/functional/src/test/java/<package>/functional/ApplicationReadinessTest.java` |
| [.gitignore.fragment](../../assets/integration-tests/.gitignore.fragment) | Append to root `.gitignore` |

Register the three modules in `settings.gradle`. Merge the relevant blocks
into an existing project without replacing its other configuration. Kotlin
uses the same fixture scopes and layout with the project's Kotlin/JVM plugin.

| Parameter | Value |
| --- | --- |
| `@JAVA_VERSION@` | Project toolchain; the example uses Java 21+ APIs |
| `@JUNIT_VERSION@` | Aligned JUnit BOM version |
| `@TESTCONTAINERS_VERSION@` | Aligned Testcontainers BOM version |
| `@TEST_PACKAGE@` | Test base package, such as `{ID}.{project}.test` |
| `@APPLICATION_IMAGE@` | Current application test image |
| `@APPLICATION_PORT@` | Application port inside its container |
| `@HEALTH_PATH@` | Actual HTTP readiness endpoint |

The template's dependency coordinates use Testcontainers 1.x, and its APIs
were checked against 1.21.4. Adapt coordinates and APIs together for another
major version. Align versions with the application.

The factory uses local Docker Compose V2.
[ComposeContainer](https://java.testcontainers.org/modules/docker_compose/)
assigns service hosts and ports during startup. Read them through its API.
Check readiness over HTTP with a startup timeout.

The sample scenario checks readiness. Add the product's functional and
security scenarios. For HTTPS, adapt the configuration and wait strategy
to the actual transport contract while retaining certificate and hostname
verification.

Run with `./gradlew :integration-tests:functional:test` and `:integration-tests:load:test`.
For a single database use `PostgreSQLContainer`.

## Build

Apply [craft.gradle](../../assets/build/craft.gradle) in the root project. Every compile
task depends on `verifySecurity`, so a bypass does not compile. Name the gate `releaseGate`.

Replace the sample tasks and modules with those registered by the application.

```groovy
def releaseChecksBeforeContainers = [
        tasks.named('test'),
        ':core:check',
        ':sdk:check',
        ':integration-tests:check',
        tasks.named('docsLint'),
        tasks.named('verifyDocumentation'),
        tasks.named('artifactIsolationTest')
].flatten()

def imageBuildTasks = ['dockerBuildIntegration', 'dockerBuildProductionTest']

imageBuildTasks.each { taskName ->
    tasks.named(taskName) {
        mustRunAfter releaseChecksBeforeContainers
    }
}

tasks.named('buildTestContainers') {
    dependsOn imageBuildTasks
}

project(':integration-tests:functional').tasks.named('test') {
    mustRunAfter rootProject.tasks.named('buildTestContainers')
}

tasks.register('releaseGate') {
    group = 'verification'
    description = 'Runs release checks and functional integration tests.'

    dependsOn releaseChecksBeforeContainers
    dependsOn tasks.named('buildTestContainers')
    dependsOn ':integration-tests:functional:test'
}
```

Configure child tasks after their registration or in the child build script.
`mustRunAfter` applies to tasks selected by the build.
Every required stage must be reachable from the gate through `dependsOn`.
Order the tasks that actually build images, not just their aggregate task.
Do not hide missing required checks behind conditional task lookup.

## Dependencies

- Align families through a BOM or `platform(...)`. Do not pin a module around it.
- Enable dependency locking and `verification-metadata.xml`.
- Inspect fat, shadow and nested JARs for duplicate classes, conflicting service descriptors and stale copies.
  `DuplicatesStrategy.EXCLUDE` does not verify the chosen copy.
- Review annotation processors and Gradle plugins as code that runs in the build.
