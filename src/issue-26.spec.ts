import test from "ava";
import { z } from "zod";
import { migrate, migrateAsync, ValidationError } from "./index.js";

// Regression tests for https://github.com/Nano-Collective/json-up/issues/26

test("migrate: failed validation does not stamp the version key onto the object returned by up()", (t) => {
	const upReturned = { name: "ab" };
	const error = t.throws(
		() =>
			migrate({
				state: { name: "start" },
				migrations: [
					{
						version: 1,
						schema: z.object({ name: z.string().min(5) }),
						up: () => upReturned,
					},
				],
			}),
		{ instanceOf: ValidationError },
	);
	t.truthy(error);
	t.false("_version" in upReturned);
	t.deepEqual(upReturned, { name: "ab" });
});

test("migrate: successful migration does not stamp the version key onto the object returned by up()", (t) => {
	const upReturned = { name: "hello" };
	const result = migrate({
		state: {},
		migrations: [
			{
				version: 1,
				schema: z.object({ name: z.string() }),
				up: () => upReturned,
			},
		],
	});
	t.deepEqual(result, { _version: 1, name: "hello" });
	t.false("_version" in upReturned);
});

test("migrate: mutating up() that returns the previous state does not pollute it on ValidationError", (t) => {
	const original = { name: "start" };
	t.throws(
		() =>
			migrate({
				state: original,
				migrations: [
					{
						version: 1,
						schema: z.object({ name: z.string().min(50) }),
						up: (state) => state as { name: string },
					},
				],
			}),
		{ instanceOf: ValidationError },
	);
	t.deepEqual(original, { name: "start" });
});

test("migrate: custom version key is not written onto the object returned by up()", (t) => {
	const upReturned = { name: "ab" };
	t.throws(
		() =>
			migrate({
				state: {},
				key: "schemaRev",
				migrations: [
					{
						version: 1,
						schema: z.object({ name: z.string().min(5) }),
						up: () => upReturned,
					},
				],
			}),
		{ instanceOf: ValidationError },
	);
	t.false("schemaRev" in upReturned);
});

test("migrateAsync: failed validation does not stamp the version key onto the object returned by up()", async (t) => {
	const upReturned = { name: "ab" };
	await t.throwsAsync(
		() =>
			migrateAsync({
				state: { name: "start" },
				migrations: [
					{
						version: 1,
						schema: z.object({ name: z.string().min(5) }),
						up: async () => upReturned,
					},
				],
			}),
		{ instanceOf: ValidationError },
	);
	t.false("_version" in upReturned);
});

test("migrateAsync: successful migration does not stamp the version key onto the object returned by up()", async (t) => {
	const upReturned = { name: "hello" };
	const result = await migrateAsync({
		state: {},
		migrations: [
			{
				version: 1,
				schema: z.object({ name: z.string() }),
				up: async () => upReturned,
			},
		],
	});
	t.deepEqual(result, { _version: 1, name: "hello" });
	t.false("_version" in upReturned);
});

test("migrate: frozen object returned by up() still migrates", (t) => {
	const result = migrate({
		state: {},
		migrations: [
			{
				version: 1,
				schema: z.object({ name: z.string() }),
				up: () => Object.freeze({ name: "frozen" }),
			},
		],
	});
	t.deepEqual(result, { _version: 1, name: "frozen" });
});

test("migrate: class instance with getter-backed fields returned by up() still validates", (t) => {
	class Doc {
		get name() {
			return "from getter";
		}
	}
	const result = migrate({
		state: {},
		migrations: [
			{
				version: 1,
				schema: z.object({ name: z.string() }),
				up: () => new Doc() as unknown as { name: string },
			},
		],
	});
	t.is(result.name, "from getter");
	t.is(result._version, 1);
});

test("migrate: throwing getter on a key the schema does not read is not invoked", (t) => {
	const upReturned = {
		name: "hello",
		get lazy(): string {
			throw new Error("should not be read");
		},
	};
	const result = migrate({
		state: {},
		migrations: [
			{
				version: 1,
				schema: z.object({ name: z.string() }),
				up: () => upReturned,
			},
		],
	});
	t.is(result.name, "hello");
});

test("migrate: schema that inspects the version key still sees the new version", (t) => {
	const result = migrate({
		state: {},
		migrations: [
			{
				version: 2,
				schema: z
					.object({ name: z.string(), _version: z.number() })
					.refine((v) => v._version === 2, "version must be 2"),
				up: () => ({ name: "x", _version: 1 }),
			},
		],
	});
	t.is(result._version, 2);
});

test("migrate: frozen result that already carries a non-configurable version key migrates", (t) => {
	const frozen = Object.freeze({ name: "x", _version: 1 });
	const result = migrate({
		state: { _version: 0 },
		migrations: [
			{
				version: 1,
				schema: z.object({ name: z.string() }),
				up: () => frozen as { name: string },
			},
		],
	});
	t.deepEqual(result, { _version: 1, name: "x" });
	t.is(frozen._version, 1);
});
