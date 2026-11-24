import { describe, expect, it } from "vitest";
import { accountHierarchy } from "../client/src/account-hierarchy";

const rows = [
  { id: 1, company_id: 1, code: "9000", name: "Parent" },
  { id: 2, company_id: 1, code: "1000", name: "Child", parent_code: "9000" },
  { id: 3, company_id: 1, code: "1001", name: "Grandchild", parent_code: "1000" },
  { id: 4, company_id: 2, code: "1002", name: "Other company", parent_code: "9000" },
];
describe("account hierarchy", () => {
  it("orders parents before children regardless of code and isolates companies", () => {
    expect(accountHierarchy(rows, "").map(r => [r.account.id, r.depth])).toEqual([[4, 0], [1, 0], [2, 1], [3, 2]]);
  });
  it("keeps ancestor context for matching children", () => {
    expect(accountHierarchy(rows, "Grandchild").map(r => [r.account.id, r.depth])).toEqual([[1, 0], [2, 1], [3, 2]]);
  });
  it("never loops or drops legacy cyclic records", () => {
    const cyclic = [{ ...rows[0], parent_code: "1000" }, rows[1]];
    expect(accountHierarchy(cyclic, "")).toHaveLength(2);
  });
});
