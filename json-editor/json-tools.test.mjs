// node json-editor/json-tools.test.mjs
import assert from "node:assert/strict";
import { convert, parse } from "./json-tools.js";

assert.equal(convert('{"b":1,"a":[1,2]}', { indent: 2, sort: true }).text,
  '{\n  "a": [\n    1,\n    2\n  ],\n  "b": 1\n}');
assert.equal(convert('{\n "a": 1,\n "b": [ 1, 2 ]\n}').text, '{"a":1,"b":[1,2]}');
assert.equal(convert("   ").text, "");
const bad = parse('{\n  "a": 1,\n  "b": \n}');
assert.ok(bad.error && bad.line === 4, `bad line ${bad.line}`);
const eof = parse('{"a": 1');
assert.ok(eof.error && eof.line === 1);
console.log("ok");
