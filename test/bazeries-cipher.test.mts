import test from "node:test";
import assert from "node:assert/strict";
import {
  encode,
  decode,
  cleanText,
  checkNumber,
  spellNumber,
} from "../src/bazeries-cipher.ts";

test("canonical vector DCODE/23 -> DLSLO", () => {
  assert.equal(encode("DCODE", "23"), "DLSLO");
  assert.equal(decode("DLSLO", "23"), "DCODE");
});

test("longer vector WEHAVETAKENTHEBRIDGE/23", () => {
  assert.equal(encode("WE HAVE TAKEN THE BRIDGE", "23"), "SCYTFPSSUTPGHSFMBSRL");
});

test("spellNumber keys square 2", () => {
  assert.equal(spellNumber(23), "TWENTYTHREE");
  assert.equal(spellNumber(1000), "ONETHOUSAND");
});

test("round-trips for assorted keys (J folded to I, non-letters dropped)", () => {
  const samples = [
    "ATTACKATDAWN",
    "THE QUICK BROWN FOX JUMPS",
    "Hello, World!",
    "CRYPTOGRAPHY 101",
  ];
  const keys = ["23", "1947", "5", "10", "203", "999999"];
  for (const s of samples) {
    for (const k of keys) {
      assert.equal(decode(encode(s, k), k), cleanText(s), `${s} @ ${k}`);
    }
  }
});

test("leading zeros are insignificant", () => {
  assert.equal(encode("DCODE", "023"), encode("DCODE", "23"));
});

test("invalid keys return empty string", () => {
  assert.equal(checkNumber("abc"), false);
  assert.equal(checkNumber("0"), false);
  assert.equal(encode("DCODE", "abc"), "");
  assert.equal(encode("DCODE", "0"), "");
  assert.equal(encode("", "23"), "");
});
