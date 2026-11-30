// ABOUTME: Unit tests for Indian currency formatting, balance calculation, and duplicate checks.
// ABOUTME: Verifies credit minus payment totals, overpayment guards, and dashboard aggregates.
import { describe, expect, it } from "vitest";
import {
  calculateCustomerSummary,
  calculateDashboardStats,
  formatINR,
  isPotentialDuplicate,
  validatePaymentAmount,
} from "@/lib/calculations";
import type { Customer, Transaction } from "@/types/ledger";

const makeCustomer = (id: string, name: string): Customer => ({
  id,
  name,
  normalizedName: name.toLowerCase(),
  createdAt: "2026-11-30T08:00:00.000Z",
  updatedAt: "2026-11-30T08:00:00.000Z",
});

const makeTx = (
  id: string,
  customerId: string,
  customerName: string,
  type: "credit" | "payment",
  amount: number,
  createdAt = "2026-11-30T09:00:00.000Z"
): Transaction => ({
  id,
  customerId,
  customerName,
  type,
  amount,
  source: "voice",
  syncStatus: "local",
  createdAt,
  updatedAt: createdAt,
});

describe("formatINR", () => {
  it("formats whole rupee amounts using Indian numbering", () => {
    expect(formatINR(500)).toBe("₹500");
    expect(formatINR(125000)).toBe("₹1,25,000");
  });

  it("formats zero cleanly", () => {
    expect(formatINR(0)).toBe("₹0");
  });
});

describe("calculateCustomerSummary", () => {
  it("computes totalCredit - totalPayments accurately", () => {
    const ramesh = makeCustomer("c1", "Ramesh");
    const txs: Transaction[] = [
      makeTx("t1", "c1", "Ramesh", "credit", 200, "2026-11-29T10:00:00.000Z"),
      makeTx("t2", "c1", "Ramesh", "credit", 500, "2026-11-30T09:00:00.000Z"),
      makeTx("t3", "c1", "Ramesh", "payment", 200, "2026-11-30T10:00:00.000Z"),
      makeTx("t4", "c2", "Lakshmi", "credit", 999, "2026-11-30T10:30:00.000Z"),
    ];

    const summary = calculateCustomerSummary(ramesh, txs);
    expect(summary.totalCredit).toBe(700);
    expect(summary.totalPayments).toBe(200);
    expect(summary.outstandingBalance).toBe(500);
    expect(summary.transactionCount).toBe(3);
    expect(summary.lastTransactionAt).toBe("2026-11-30T10:00:00.000Z");
  });

  it("returns zero balance for customer with no transactions", () => {
    const lakshmi = makeCustomer("c2", "Lakshmi");
    const summary = calculateCustomerSummary(lakshmi, []);
    expect(summary.outstandingBalance).toBe(0);
    expect(summary.lastTransactionAt).toBeNull();
  });
});

describe("calculateDashboardStats", () => {
  it("aggregates total outstanding, pending customers, and today totals", () => {
    const ramesh = makeCustomer("c1", "Ramesh");
    const lakshmi = makeCustomer("c2", "Lakshmi");
    const suresh = makeCustomer("c3", "Suresh");

    const now = new Date("2026-11-30T12:00:00.000Z");
    const txs: Transaction[] = [
      makeTx("t1", "c1", "Ramesh", "credit", 300, "2026-11-28T10:00:00.000Z"),
      makeTx("t2", "c1", "Ramesh", "credit", 200, "2026-11-30T08:00:00.000Z"),
      makeTx("t3", "c1", "Ramesh", "payment", 100, "2026-11-30T09:00:00.000Z"),
      makeTx("t4", "c2", "Lakshmi", "credit", 250, "2026-11-30T10:00:00.000Z"),
      makeTx("t5", "c3", "Suresh", "credit", 100, "2026-11-29T10:00:00.000Z"),
      makeTx("t6", "c3", "Suresh", "payment", 100, "2026-11-29T12:00:00.000Z"),
    ];

    const summaries = [ramesh, lakshmi, suresh].map((c) =>
      calculateCustomerSummary(c, txs)
    );

    const stats = calculateDashboardStats(summaries, txs, now);
    expect(stats.totalOutstanding).toBe(650);
    expect(stats.customersWithPendingBalance).toBe(2);
    expect(stats.todayCredit).toBe(450);
    expect(stats.todayPayments).toBe(100);
  });
});

describe("validatePaymentAmount", () => {
  it("blocks payments that exceed outstanding balance without explicit adjustment", () => {
    const result = validatePaymentAmount(200, 300, false);
    expect(result.valid).toBe(false);
    expect(result.reason).toBeTruthy();
  });

  it("allows partial and exact payments", () => {
    expect(validatePaymentAmount(500, 200, false).valid).toBe(true);
    expect(validatePaymentAmount(500, 500, false).valid).toBe(true);
  });

  it("allows overpayment when explicit adjustment is enabled", () => {
    expect(validatePaymentAmount(200, 300, true).valid).toBe(true);
  });
});

describe("isPotentialDuplicate", () => {
  it("detects identical customer, type, and amount within duplicate window", () => {
    const nowMs = new Date("2026-11-30T12:00:10.000Z").getTime();
    const existing: Transaction[] = [
      makeTx("t1", "c1", "Ramesh", "credit", 500, "2026-11-30T12:00:02.000Z"),
    ];

    expect(
      isPotentialDuplicate(
        existing,
        { customerId: "c1", type: "credit", amount: 500 },
        nowMs
      )
    ).toBe(true);
  });

  it("does not flag different amount or outside time window", () => {
    const nowMs = new Date("2026-11-30T12:01:00.000Z").getTime();
    const existing: Transaction[] = [
      makeTx("t1", "c1", "Ramesh", "credit", 500, "2026-11-30T12:00:02.000Z"),
    ];

    expect(
      isPotentialDuplicate(
        existing,
        { customerId: "c1", type: "credit", amount: 500 },
        nowMs
      )
    ).toBe(false);
  });
});
