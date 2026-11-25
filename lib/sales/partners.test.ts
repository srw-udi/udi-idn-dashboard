import { test } from "node:test";
import assert from "node:assert/strict";
import { countSigned, isMouSigned } from "./partners";

test("an MoU cell that says it is signed", () => {
  for (const v of ["Signed", "MoU signed", "SIGNED ✅", "Sudah sign", "sudah ttd", "Sudah tanda tangan", "Done - signed", "Signed (2026-03-02)", "Ditandatangani", "Sign"])
    assert.equal(isMouSigned(v), true, v);
});

test("an MoU cell that is not signed yet, or empty", () => {
  for (const v of ["", "-", "Not signed", "Not yet signed", "Unsigned", "Belum sign", "belum ttd", "Belum ditandatangani", "To be signed", "Waiting to sign",
    "In progress", "Draft", "Drafting MoU", "Need to sign", "Pending signature", "Sign next week", "Review"])
    assert.equal(isMouSigned(v), false, v);
});

test("signed partners are counted from grouped MoU values", () => {
  assert.equal(countSigned([{ mou: "Signed", n: 3 }, { mou: "Belum sign", n: 2 }, { mou: "", n: 5 }, { mou: "sudah ttd", n: 1 }]), 4);
});
