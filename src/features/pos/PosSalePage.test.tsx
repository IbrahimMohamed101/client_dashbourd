// @vitest-environment jsdom
import { act, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PosSalePage } from "./PosSalePage";
import { fetchPosCatalog, type PublishedPosCatalog } from "./catalogApi";
import { POS_CATALOG_POLL_MS, setPosPaymentOpen } from "./posCatalogRefresh";

vi.mock("./catalogApi", () => ({
  posCatalogKey: ["pos-catalog", "published"],
  fetchPosCatalog: vi.fn(),
}));
vi.mock("./PosOperationsShell", () => ({
  PosOperationsShell: ({ catalog }: { catalog: { revision: number } }) =>
    <p>menu revision {catalog.revision}</p>,
}));

async function flush() { await act(async () => { await vi.advanceTimersByTimeAsync(1); }); }

describe("POS catalog poll vs payment dialog", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: false });
    vi.mocked(fetchPosCatalog).mockReset();
    vi.mocked(fetchPosCatalog).mockResolvedValue({ revision: 1, categories: [], products: [] });
  });
  afterEach(() => { act(() => setPosPaymentOpen(false)); vi.useRealTimers(); });

  function renderPage() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}><PosSalePage /></QueryClientProvider>);
  }

  it("polls every minute while no payment dialog is open", async () => {
    renderPage();
    await flush();
    expect(screen.getByText("menu revision 1")).toBeInTheDocument();
    expect(fetchPosCatalog).toHaveBeenCalledTimes(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(POS_CATALOG_POLL_MS + 10); });
    expect(fetchPosCatalog).toHaveBeenCalledTimes(2);
  });

  it("an interval scheduled before the dialog opened does not fire while it is open", async () => {
    renderPage();
    await flush();
    expect(fetchPosCatalog).toHaveBeenCalledTimes(1);
    // The 60 s interval is already running; open payment half-way through it.
    await act(async () => { await vi.advanceTimersByTimeAsync(POS_CATALOG_POLL_MS / 2); });
    act(() => setPosPaymentOpen(true));
    await act(async () => { await vi.advanceTimersByTimeAsync(POS_CATALOG_POLL_MS * 3); });
    expect(fetchPosCatalog).toHaveBeenCalledTimes(1);
    // Closing the dialog resumes polling.
    act(() => setPosPaymentOpen(false));
    await act(async () => { await vi.advanceTimersByTimeAsync(POS_CATALOG_POLL_MS + 10); });
    expect(fetchPosCatalog).toHaveBeenCalledTimes(2);
  });

  it("cancels a catalog refetch already in flight when the dialog opens", async () => {
    renderPage();
    await flush();
    let resolveLate!: (value: PublishedPosCatalog) => void;
    vi.mocked(fetchPosCatalog).mockImplementationOnce(() => new Promise((resolve) => { resolveLate = resolve; }));
    await act(async () => { await vi.advanceTimersByTimeAsync(POS_CATALOG_POLL_MS + 10); });
    expect(fetchPosCatalog).toHaveBeenCalledTimes(2);
    act(() => setPosPaymentOpen(true));
    await act(async () => { resolveLate({ revision: 2, categories: [], products: [] }); });
    await flush();
    await flush();
    expect(screen.getByText("menu revision 1")).toBeInTheDocument();
    expect(screen.queryByText("menu revision 2")).not.toBeInTheDocument();
  });
});
