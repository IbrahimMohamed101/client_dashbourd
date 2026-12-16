// @vitest-environment jsdom

import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { expect, test, vi } from "vitest";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: ReactNode }) => <a>{children}</a>,
}));

import { SubscriptionHeader } from "../src/components/pages/subscriptions/details/subscription-header";
import type { Subscription } from "../src/types/subscriptionTypes";

const noop = () => {};

function renderHeader(stacked: boolean) {
  const subscription = {
    _id: "sub-1",
    status: "active",
    stacking: { hasEntitlementBatches: stacked },
  } as unknown as Subscription;
  render(
    <SubscriptionHeader
      subscription={subscription}
      onFreeze={noop}
      onExtend={noop}
      onCancel={noop}
      onUnfreeze={noop}
      onSkip={noop}
    />
  );
}

test("shows the skip action for a regular active subscription", () => {
  renderHeader(false);
  expect(screen.queryByText("تخطي أيام")).not.toBeNull();
});

test("hides the skip action for a combined (stacked) subscription", () => {
  renderHeader(true);
  expect(screen.queryByText("تخطي أيام")).toBeNull();
});
