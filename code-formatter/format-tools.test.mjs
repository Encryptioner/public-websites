// node code-formatter/format-tools.test.mjs
import assert from "node:assert/strict";
import { minifyCss, minifyHtml, minifyXml, run } from "./format-tools.js";

assert.equal(minifyCss('/* c */\na :hover , b > c {\n  color : red ;\n  content: "a  b;" ;\n}'),
  'a :hover,b>c{color:red;content:"a  b;"}');
assert.equal(minifyCss("a{margin:calc(1px + 2px);}"), "a{margin:calc(1px + 2px)}");
assert.equal(minifyHtml('<!-- x -->\n<div>\n  <b>a</b> <i>b</i>\n<pre>  keep\n  me</pre></div>'),
  '<div> <b>a</b> <i>b</i> <pre>  keep\n  me</pre></div>');
assert.equal(minifyXml('<a>\n  <!-- c --><b x="1"/>\n  <![CDATA[ a  b ]]>\n</a>'), '<a><b x="1"/><![CDATA[ a  b ]]></a>');
assert.deepEqual(await run("json", "minify", '{ "a": 1 }'), { text: '{"a":1}' });
assert.equal((await run("css", "minify", "a { b: c }")).text, "a{b:c}");
console.log("ok");
