// ABOUTME: Generates realistic village grocery shop sample customers and transactions.
// ABOUTME: Used for initial demo seeding and one-click demo data reset.
import type { Customer, Transaction } from "@/types/ledger";

export function createSampleData(now: Date = new Date()): {
  customers: Customer[];
  transactions: Transaction[];
} {
  const hoursAgo = (h: number) =>
    new Date(now.getTime() - h * 60 * 60 * 1000).toISOString();
  const daysAgo = (d: number) =>
    new Date(now.getTime() - d * 24 * 60 * 60 * 1000).toISOString();

  const customers: Customer[] = [
    {
      id: "cust-ramesh",
      name: "Ramesh",
      normalizedName: "ramesh",
      createdAt: daysAgo(14),
      updatedAt: hoursAgo(3),
    },
    {
      id: "cust-lakshmi",
      name: "Lakshmi",
      normalizedName: "lakshmi",
      createdAt: daysAgo(12),
      updatedAt: hoursAgo(5),
    },
    {
      id: "cust-suresh",
      name: "Suresh",
      normalizedName: "suresh",
      createdAt: daysAgo(10),
      updatedAt: daysAgo(1),
    },
    {
      id: "cust-kumar",
      name: "Kumar",
      normalizedName: "kumar",
      createdAt: daysAgo(8),
      updatedAt: hoursAgo(2),
    },
    {
      id: "cust-meena",
      name: "Meena",
      normalizedName: "meena",
      createdAt: daysAgo(6),
      updatedAt: daysAgo(2),
    },
  ];

  const transactions: Transaction[] = [
    {
      id: "tx-sample-1",
      customerId: "cust-ramesh",
      customerName: "Ramesh",
      type: "credit",
      amount: 350,
      note: "Rice, dal, cooking oil",
      source: "manual",
      syncStatus: "local",
      createdAt: daysAgo(3),
      updatedAt: daysAgo(3),
    },
    {
      id: "tx-sample-2",
      customerId: "cust-ramesh",
      customerName: "Ramesh",
      type: "payment",
      amount: 150,
      note: "Cash payment",
      source: "voice",
      rawTranscript: "Ramesh paid 150",
      language: "en-IN",
      syncStatus: "local",
      createdAt: hoursAgo(3),
      updatedAt: hoursAgo(3),
    },
    {
      id: "tx-sample-3",
      customerId: "cust-lakshmi",
      customerName: "Lakshmi",
      type: "credit",
      amount: 280,
      note: "Vegetables and milk",
      source: "voice",
      rawTranscript: "Lakshmi 280 rupees",
      language: "en-IN",
      syncStatus: "local",
      createdAt: hoursAgo(5),
      updatedAt: hoursAgo(5),
    },
    {
      id: "tx-sample-4",
      customerId: "cust-suresh",
      customerName: "Suresh",
      type: "credit",
      amount: 100,
      note: "Tea and snacks",
      source: "voice",
      rawTranscript: "Suresh 100",
      language: "en-IN",
      syncStatus: "local",
      createdAt: daysAgo(1),
      updatedAt: daysAgo(1),
    },
    {
      id: "tx-sample-5",
      customerId: "cust-kumar",
      customerName: "Kumar",
      type: "credit",
      amount: 600,
      note: "Monthly provisions",
      source: "manual",
      syncStatus: "local",
      createdAt: daysAgo(2),
      updatedAt: daysAgo(2),
    },
    {
      id: "tx-sample-6",
      customerId: "cust-kumar",
      customerName: "Kumar",
      type: "payment",
      amount: 200,
      note: "Partial cash payment",
      source: "voice",
      rawTranscript: "Kumar paid 200",
      language: "en-IN",
      syncStatus: "local",
      createdAt: hoursAgo(2),
      updatedAt: hoursAgo(2),
    },
    {
      id: "tx-sample-7",
      customerId: "cust-meena",
      customerName: "Meena",
      type: "credit",
      amount: 180,
      note: "Sugar and soap",
      source: "voice",
      rawTranscript: "Meena 180 rupees",
      language: "en-IN",
      syncStatus: "local",
      createdAt: daysAgo(2),
      updatedAt: daysAgo(2),
    },
    {
      id: "tx-sample-8",
      customerId: "cust-meena",
      customerName: "Meena",
      type: "payment",
      amount: 180,
      note: "Settled in full",
      source: "manual",
      syncStatus: "local",
      createdAt: daysAgo(1),
      updatedAt: daysAgo(1),
    },
  ];

  return { customers, transactions };
}
