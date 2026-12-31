# Secure coding

## Input

- Validate on the server. Validation in a client is for convenience.
- Validate syntax at the entrance with a schema: type, length, format, range, allowed fields. Reject
  unknown fields.
- Validate meaning in the operation owner: state, balance, date, ownership.
- Decode and normalize once, then validate the normalized value. Use the same value afterwards.
- Do not rely on a WAF or on a list of forbidden patterns.

## Server-side state

- Load amount, currency, price, recipient, role, owner and state from server records.
  A request identifies the target and nothing more.
- Take the user from the session or token. Do not accept a user identifier from the body for the caller.
- Sign state that passes through the client. A signature proves the origin, not the permission: check
  the permission as well.

## Injection

| Target | Rule |
| --- | --- |
| SQL | Bind every value as a parameter. Select column names, table names and sort direction from a fixed list. |
| NoSQL | Accept typed scalars. Reject objects where a string is expected, such as `{"$ne": null}`. |
| Redis and other protocols | Use the client library with separate arguments. Do not build commands from strings. |
| Shell | Do not use a shell. Pass the program and an argument array. |
| LDAP, XPath, templates | Use the parameter or escape function of the library. Do not compile templates from user input. |
| HTTP headers, logs | Reject line breaks. |
| Model prompts | Treat all content as data. Tools called by the model run with the rights of the user, through the operation owner. |

## Browser output

- Use output that encodes by default: framework bindings, `textContent`.
- Encode for the exact context: HTML, attribute, URL, JavaScript, CSS.
- Allow only `https:`, `http:` and `mailto:` in links from users.
- Sanitize HTML that users may submit with a maintained allowlist sanitizer, such as DOMPurify,
  immediately before the sink.
- Send a Content-Security-Policy. Start with
  `default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'` and open only what
  the application needs.

## Files and archives

- Generate the storage name. Keep the user's name as data.
- When a name from outside must select a file: resolve against the root, normalize, check the prefix,
  resolve symbolic links, check the prefix again.
- Determine the type from the content. Serve user files as attachments from a separate origin.
- Bound size, entry count, nesting and unpacked size before extraction:
  [resource-limits.md](resource-limits.md).

## XML

Disable document types, external general and parameter entities, external DTD and schema access, XInclude
and entity expansion. Test the parser with an external entity and an entity expansion payload.

## Outgoing requests to user addresses

Allow `https` only. Resolve the name, reject private, loopback, link-local and metadata addresses, and
connect to the resolved address. Repeat the check for every redirect. Bound time and response size.

## Regular expressions

Use RE2 or patterns without nested quantifiers. Bound the input length. Do not run patterns supplied by
users in a backtracking engine. Compile patterns once and keep them in `constant`.

## Webhooks

1. Verify the signature over the raw bytes, in constant time, before parsing.
2. Reject a signature outside the time window.
3. Store the event identifier with a unique constraint. Ignore repeated events.
4. Do not rely on order or on event times. Fetch the current state from the provider.
5. Compare identifier, amount, currency and state with the server record.
6. Call the operation owner.

## Authentication

- Use an identity provider or the maintained library of the framework.
- Hash passwords with Argon2id: at least 19 MiB memory, 2 iterations, parallelism 1. Alternatives:
  scrypt with N=2^17, r=8, p=1; PBKDF2-HMAC-SHA-256 with at least 600,000 iterations where FIPS is
  required; bcrypt with cost 10 or more for existing systems, with a rule for input over 72 bytes.
  Compare with the
  [OWASP cheat sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)
  during maintenance.
- Return the same answer and take the same time for an unknown account and a wrong password.
- Require authentication again, preferably with a passkey, for irreversible actions: deletion of an
  account, change of payout details, granting admin rights.
- Make recovery codes, invitations and confirmation links single-use, short-lived and bound to the
  account. Store only their hash.

## Sessions

- Store the session identifier in a cookie with `Secure`, `HttpOnly` and `SameSite=Lax` or `Strict`.
- Do not store access or refresh tokens in `localStorage`. Use a backend for the frontend.
- Accept a session identifier only from the cookie. Rotate it after authentication and after a change of
  rights.
- Protect state-changing requests with CSRF tokens. `SameSite` is an additional barrier.
- `GET` requests change nothing.
- Set idle and absolute expiry. Allow the user to end all sessions.

## Authorization

- Deny by default. List public endpoints in one file.
- Name a permission by resource, action and extent: `article.edit.own`, `article.edit.any`.
- Define roles as sets of permissions in one place. Check permissions in code, not role names.
- Check the permission with the target: `requirePermission(user, ARTICLE_EDIT, article)`.
- Filter lists, searches, counts and exports by the same rule as single records.
- Include the tenant in every query of tenant data. Use row-level security or composite keys where the
  database supports them.
- An explicit denial overrides an allowed permission.

## Updates of an installed application

- Sign releases with a key that is not in the build system of the application. Ship the public key inside.
- Download over TLS. Verify signature, version and product before the file is opened or run.
- Refuse an older version. Keep the previous one to return to when the new one does not start.
- Use the updater of the platform or the framework. Do not write one.

## Errors

- Define application errors with a stable `code`. Handle them in the central mapper.
- Return `{ "code": "ORDER_NOT_FOUND", "details": "safe message" }`.
- Return the same answer for a missing record and a record of another user.
- Do not return a stack trace, SQL, paths, versions or messages of other systems.
- Do not catch an error and continue as if the operation had succeeded.

## Cryptography

- Do not design algorithms or protocols. Use maintained libraries.
- Encrypt with AES-GCM or ChaCha20-Poly1305. Generate the nonce inside `encrypt()` and store it with the
  ciphertext. Never repeat a nonce under one key. Rotate a key well before 2^32 encryptions.
- Pass tenant, record identifier and format version as additional authenticated data.
- Store a key identifier with the ciphertext to allow rotation.
- Use HMAC or a digital signature for authenticity. A plain hash proves nothing against an attacker.
- Derive keys with HKDF and a context string. Use a separate key for each purpose.
- Sign with Ed25519 or ECDSA P-256. Exchange keys with X25519, authenticate the peer and pass the result
  through a KDF.
- Compare tokens, signatures and hashes with the constant-time function of the platform.
- Generate secrets with the system's cryptographic generator, at least 128 bits.
- Do not use MD5, SHA-1, DES, 3DES, RC4, ECB, RSA below 2048 bits or PKCS#1 v1.5 encryption.
- Keep the algorithm replaceable. Inventory keys, certificates and formats for data that must stay
  confidential for many years, and plan the move to ML-KEM and ML-DSA through standard protocols.

## Secrets in memory

Load secrets from the secret store or environment at startup. Do not cache plaintext longer than
needed. Overwrite byte arrays that held keys. Exclude secrets from dumps, error reports and text representations.
