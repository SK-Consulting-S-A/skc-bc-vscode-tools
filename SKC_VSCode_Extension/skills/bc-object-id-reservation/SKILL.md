---
name: bc-object-id-reservation
description: "Reserve and reuse Business Central object IDs before creating new numbered AL objects. Use when a repository documents the appObjectIdReservationProjects/reserveObjects contract and the developer asks to add a table, table extension, page, page extension, codeunit, report, report extension, query, XMLport, enum, enum extension, permission set, or permission set extension, including a move into another AL project. Do not use for same-project edits, renames, file moves, or unnumbered AL declarations."
argument-hint: "Describe the numbered AL objects to create and the target project."
---

# Business Central Object ID Reservation

Reserve object IDs from the registered Business Central ledger before writing a new numbered AL declaration. A local `al_getnextobjectid`, an unused manifest range, or an apparent gap is not a reservation.

## Preconditions

Use this skill only when all of the following are true:

- The repository contains a documented `appObjectIdReservationProjects` / `reserveObjects` contract.
- The Microsoft-hosted Business Central MCP connection uses `ConfigurationName = SKC - AL Object ID Reservation` and exposes exactly two tools: `appObjectIdReservationProjects` with read plus `reserveObjects`, and read-only `appObjectIdReservations`. Verify that project and receipt reads work before reserving.
- Both tools must reject create, update, and delete operations. The configuration must not expose `appObjectIdConfirmationProjects`, `confirmObjects`, queries, dynamic tool mode, or read-only object discovery.
- A blank configuration name is not valid because the extension never installs the reservation configuration as the default. Confirmation belongs to trusted PR automation only.
- The target mapping, assigned range, registered suffix, and completed occupied-ID inventory are enabled in Business Central.

If any precondition is false, stop before generating the declaration. Do not choose a local fallback ID. Report the missing mapping, inventory, permission, or MCP write configuration.

## Supported Declarations

Reserve independently in these collision domains:

`Table`, `TableExtension`, `Page`, `PageExtension`, `Codeunit`, `Report`, `ReportExtension`, `Query`, `XmlPort`, `Enum`, `EnumExtension`, `PermissionSet`, `PermissionSetExtension`.

Reject unnumbered declarations such as `Profile`, `ProfileExtension`, `PageCustomization`, `ControlAddIn`, `Entitlement`, and `Interface`.

## Reservation Record

Persist `.github/al-object-id-reservations.json` in the target repository. Its shape is defined by [the reservation schema](./assets/reservation-file.schema.json). The file contains non-secret lookup metadata only; never put tokens, environment names, passwords, tenant IDs, or PR automation credentials in it.

For each reservation request:

1. Generate one request key before the MCP call and persist it with status `pending`.
2. Persist canonical repository, branch, project path, app GUID, purpose, claim keys, and requested object types.
3. Never regenerate the key after a timeout or lost response. Retry with the same inputs.
4. After a successful receipt, persist `reservationReference`, the returned object IDs, saved suffix, and status `held`.
5. Treat reservation references as lookup hints, not authorization. Business Central validates the binding and exact claims again during PR confirmation.

Use exactly one unassigned reservation batch for all currently new declarations. A batch accepts 1-25 claims. Stop if the caller asks for more than 25 claims; do not split one creation request into independently confirmable holds.

A later PR push may introduce additional objects after earlier claims are Assigned. In that case, keep the existing references for recheck and reserve one additional Held batch containing only the newly introduced 1-25 claims. Never request IDs again for previously Assigned type/ID claims, and never expect one request to modify an existing assigned receipt.

## Procedure

1. Identify the exact AL project that will own each declaration. Read its `app.json` app GUID and declared `idRanges`; identify the repository-relative project path and current Git branch.
2. Normalize the repository to `owner/repository`. Normalize the project path to `/` separators without a leading `./` or redundant separators.
3. Discover project rows through Business Central MCP. Require exactly one row matching app GUID, repository, and project path. Require it to be enabled and inventory-complete.
4. Compare the requested object kinds with the supported numbered domains. Use a unique claim key for every declaration in the batch.
5. Create or load the pending reservation record. Reuse the exact request key for a retry; changed inputs require a new key only after confirming the previous request did not reserve anything.
6. Call `reserveObjects` with `requestKey`, repository, branch, project path, app GUID, purpose, and JSON-encoded claims.
7. Decode the action's OData `value` string as JSON. Require `success:true`. On failure, preserve the pending record, stop, and report the machine `errorCode`.
8. Verify that every requested claim is present exactly once and that every returned ID lies in the configured project range. Use the suffix saved in the receipt; do not read a suffix from `AppSourceCop.json` or infer it from existing code.
9. Generate declarations with the exact returned type and ID. Each object name must end with the saved suffix. Then validate the AL files.
10. Return the reservation reference and instruct the developer to include `AL-Object-ID-Reservation: <reference>` in the PR body. The tracked metadata file is another supported lookup source, so manually opened PRs can add only the marker.

## Retry and Failure Rules

- Exact retry: same caller, request key, and inputs. Expect the same reservation reference and IDs with `isRetry:true`.
- Changed inputs with the same key: stop on `OBJID_REQUEST_KEY_CONFLICT`.
- Missing suffix, ambiguous binding, disabled project, incomplete inventory, or exhausted range: stop without generating an object.
- Never call block-reservation `Confirm`, `Cancel`, or `Expire` actions from a developer workflow.
- Ordinary edits, same-project renames, file moves within the same AL project, or ID-preserving declaration changes do not request a new ID.
- Moving a numbered declaration into another registered app or AL project requires that target project's reservation workflow; do not reuse the source assignment across projects.
- On a later push, trusted PR automation reuses the same reservation. It may update a same-PR declaration-name snapshot when the saved suffix remains exact. It must never ask the developer connection to confirm an assignment.

## PR Handoff

Before opening the PR, ensure the branch contains:

- the AL declarations with the reserved type, ID, and saved suffix;
- the updated `.github/al-object-id-reservations.json` row;
- the `AL-Object-ID-Reservation` marker in the PR description for manual discoverability.

Do not describe the reference as approval. It is only a hint used to locate the immutable BC receipt.
