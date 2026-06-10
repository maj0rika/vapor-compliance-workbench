import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act, fireEvent } from '@testing-library/react';
import { ThemeProvider } from '@vapor-ui/core';
import { CompliancePage } from './CompliancePage';
import type { ComplianceReport as EngineReport } from '../compliance/types';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function renderWithTheme(ui: React.ReactElement) {
  return render(<ThemeProvider defaultTheme="light">{ui}</ThemeProvider>);
}

/** Creates a manually-controlled promise (deferred pattern). */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** Builds a minimal valid EngineReport accepted by adaptEngineReport. */
function makeEngineReport(
  generatedAt: string,
  gateIds = ['layout-overflow', 'vapor-components'],
): EngineReport {
  return {
    generatedAt,
    overallScore: 80,
    overallStatus: 'PASS',
    gates: gateIds.map((gateId) => ({
      gateId,
      name: gateId,
      status: 'PASS',
      evidence: [],
      fixGuide: [],
    })),
  };
}

/** Returns a fetch mock that resolves with the given EngineReport JSON. */
function makeFetchMock(promise: Promise<EngineReport>) {
  return vi.fn(() =>
    promise.then((report) => ({
      ok: true,
      json: () => Promise.resolve(report),
    })),
  );
}

/** Flushes the microtask queue thoroughly (fetch → json → state-update chain). */
async function flushMicrotasks() {
  for (let i = 0; i < 10; i++) {
    await Promise.resolve();
  }
}

// ---------------------------------------------------------------------------
// Setup / teardown
// ---------------------------------------------------------------------------

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('CompliancePage — characterization', () => {
  // -------------------------------------------------------------------------
  // Case 1: 600 ms minimum-load floor
  // -------------------------------------------------------------------------
  describe('Case 1: 600ms 최소 로딩 플로어', () => {
    it('at +599ms the running indicator is visible and report UI absent', async () => {
      const engineReport = makeEngineReport('2026-06-10T00:00:00Z');
      const d = deferred<EngineReport>();
      vi.stubGlobal('fetch', makeFetchMock(d.promise));

      renderWithTheme(<CompliancePage />);

      // Resolve the network response immediately
      await act(async () => {
        d.resolve(engineReport);
        await flushMicrotasks();
      });

      // Advance to just before the 600ms floor expires
      await act(async () => {
        await vi.advanceTimersByTimeAsync(599);
      });

      expect(screen.getByText('컴플라이언스 검사 실행 중…')).toBeInTheDocument();
      expect(screen.queryByRole('region', { name: '검사 정보' })).not.toBeInTheDocument();
      // aria-label is on the section element, check for report presence differently
      expect(
        screen.queryByText('마지막 검사:', { exact: false }),
      ).not.toBeInTheDocument();
    });

    it('at +600ms the report UI appears and the running indicator is gone', async () => {
      const engineReport = makeEngineReport('2026-06-10T00:00:00Z');
      const d = deferred<EngineReport>();
      vi.stubGlobal('fetch', makeFetchMock(d.promise));

      renderWithTheme(<CompliancePage />);

      await act(async () => {
        d.resolve(engineReport);
        await flushMicrotasks();
      });

      await act(async () => {
        await vi.advanceTimersByTimeAsync(600);
      });

      expect(screen.queryByText('컴플라이언스 검사 실행 중…')).not.toBeInTheDocument();
      expect(
        screen.getByText('마지막 검사:', { exact: false }),
      ).toBeInTheDocument();
    });
  });

  // -------------------------------------------------------------------------
  // Case 2: Auto-select first gate
  // -------------------------------------------------------------------------
  describe('Case 2: 첫 번째 게이트 자동 선택', () => {
    it('after mount scan resolves, first gate is aria-selected and its card is visible', async () => {
      // layout-overflow gate name maps to '레이아웃 품질' in GATE_META
      const engineReport = makeEngineReport('2026-06-10T00:00:00Z', [
        'layout-overflow',
        'vapor-components',
      ]);
      const d = deferred<EngineReport>();
      vi.stubGlobal('fetch', makeFetchMock(d.promise));

      renderWithTheme(<CompliancePage />);

      await act(async () => {
        d.resolve(engineReport);
        await flushMicrotasks();
      });

      await act(async () => {
        await vi.advanceTimersByTimeAsync(600);
      });

      // The checklist item for the first gate should be aria-selected="true"
      // The checklist uses role="option" inside a listbox
      const selectedOption = screen.getAllByRole('option').find((el) =>
        el.getAttribute('aria-selected') === 'true',
      );
      expect(selectedOption).toBeDefined();
      // The selected option should be the first gate: layout-overflow → '레이아웃 품질'
      expect(selectedOption!.textContent).toMatch('레이아웃 품질');

      // The gate card detail is also visible; the name appears at least once
      // (checklist item + gate card heading both show the gate name)
      expect(screen.getAllByText('레이아웃 품질').length).toBeGreaterThanOrEqual(1);
    });
  });

  // -------------------------------------------------------------------------
  // Case 3: Error state
  // -------------------------------------------------------------------------
  describe('Case 3: 에러 상태', () => {
    it('HTTP 500 → error banner with correct text; no report UI; running indicator gone', async () => {
      const failFetch = vi.fn(() =>
        Promise.resolve({
          ok: false,
          status: 500,
        }),
      );
      vi.stubGlobal('fetch', failFetch);

      renderWithTheme(<CompliancePage />);

      // Error path does NOT go through the 600ms setTimeout, only needs microtask flush
      await act(async () => {
        await flushMicrotasks();
      });

      const banner = screen.getByTestId('compliance-engine-error');
      expect(banner).toBeInTheDocument();
      expect(banner).toHaveTextContent(/Engine Failure: HTTP 500/);

      expect(screen.queryByText('컴플라이언스 검사 실행 중…')).not.toBeInTheDocument();
      expect(
        screen.queryByText('마지막 검사:', { exact: false }),
      ).not.toBeInTheDocument();
    });
  });

  // -------------------------------------------------------------------------
  // Case 4: Race cancellation
  // -------------------------------------------------------------------------
  describe('Case 4: 경쟁 취소 (race cancellation)', () => {
    it('second scan result commits; first (slow) scan resolving after does not overwrite', async () => {
      const ts1 = '2026-06-10T01:00:00Z';
      const ts2 = '2026-06-10T02:00:00Z';

      // report1: layout-overflow + documentation gates
      // report2: vapor-components + design-tokens gates
      // These map via GATE_META:
      //   layout-overflow → '레이아웃 품질'
      //   documentation → '문서 준비도'
      //   vapor-components → 'Vapor 컴포넌트 사용'
      //   design-tokens → '토큰 & 스타일'
      const report1 = makeEngineReport(ts1, ['layout-overflow', 'documentation']);
      const report2 = makeEngineReport(ts2, ['vapor-components', 'design-tokens']);

      const dFirst = deferred<EngineReport>();
      const dSecond = deferred<EngineReport>();
      let callCount = 0;

      const fetchMock = vi.fn(() => {
        callCount += 1;
        const d = callCount === 1 ? dFirst : dSecond;
        return d.promise.then((report) => ({
          ok: true,
          json: () => Promise.resolve(report),
        }));
      });
      vi.stubGlobal('fetch', fetchMock);

      renderWithTheme(<CompliancePage />);

      // mount has triggered first (slow) scan — run button is disabled while isRunning=true.
      // Use reset to cancel the first in-flight scan (advances fetchIdRef, clears isRunning),
      // then click run to start the second scan.
      await act(async () => {
        fireEvent.click(screen.getByTestId('compliance-action-reset'));
      });

      // fetchIdRef is now 2 (reset advanced it from 1 to 2), isRunning=false
      // Click 검사 실행 to start second scan (fetchId will be 3)
      await act(async () => {
        fireEvent.click(screen.getByTestId('compliance-action-run'));
      });

      // Resolve second scan (faster), then advance past floor
      await act(async () => {
        dSecond.resolve(report2);
        await flushMicrotasks();
      });

      await act(async () => {
        await vi.advanceTimersByTimeAsync(600);
      });

      // Second scan's gates should be visible (name appears in checklist + gate card heading)
      expect(screen.getAllByText('Vapor 컴포넌트 사용').length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText('토큰 & 스타일').length).toBeGreaterThanOrEqual(1);

      // Now resolve the first (stale) scan — fetchId=1 vs current fetchIdRef=3 → silently discarded
      await act(async () => {
        dFirst.resolve(report1);
        await flushMicrotasks();
      });

      await act(async () => {
        await vi.advanceTimersByTimeAsync(600);
      });

      // Report should still show second scan's gates, NOT first scan's
      expect(screen.getAllByText('Vapor 컴포넌트 사용').length).toBeGreaterThanOrEqual(1);
      // '문서 준비도' is from report1 only — must not appear after stale resolve
      expect(screen.queryByText('문서 준비도')).not.toBeInTheDocument();
    });
  });

  // -------------------------------------------------------------------------
  // Case 5: handleReset
  // -------------------------------------------------------------------------
  describe('Case 5: handleReset', () => {
    it('after report loaded, reset clears report and shows placeholder', async () => {
      const engineReport = makeEngineReport('2026-06-10T00:00:00Z');
      const d = deferred<EngineReport>();
      vi.stubGlobal('fetch', makeFetchMock(d.promise));

      renderWithTheme(<CompliancePage />);

      await act(async () => {
        d.resolve(engineReport);
        await flushMicrotasks();
      });

      await act(async () => {
        await vi.advanceTimersByTimeAsync(600);
      });

      // Report should be visible
      expect(screen.getByText('마지막 검사:', { exact: false })).toBeInTheDocument();

      // Click reset
      await act(async () => {
        fireEvent.click(screen.getByTestId('compliance-action-reset'));
      });

      expect(screen.queryByText('마지막 검사:', { exact: false })).not.toBeInTheDocument();
      expect(screen.queryByTestId('compliance-engine-error')).not.toBeInTheDocument();
      expect(screen.queryByText('컴플라이언스 검사 실행 중…')).not.toBeInTheDocument();
      expect(screen.getByText('검사를 실행하세요.')).toBeInTheDocument();
    });

    it('reset while fetch in-flight → resolving that fetch later commits nothing', async () => {
      const engineReport = makeEngineReport('2026-06-10T00:00:00Z');
      const dMount = deferred<EngineReport>();
      vi.stubGlobal('fetch', makeFetchMock(dMount.promise));

      renderWithTheme(<CompliancePage />);

      // In-flight: do NOT resolve yet; click reset immediately
      await act(async () => {
        fireEvent.click(screen.getByTestId('compliance-action-reset'));
      });

      // Placeholder should be showing
      expect(screen.getByText('검사를 실행하세요.')).toBeInTheDocument();

      // Now resolve the stale fetch
      await act(async () => {
        dMount.resolve(engineReport);
        await flushMicrotasks();
      });

      await act(async () => {
        await vi.advanceTimersByTimeAsync(600);
      });

      // Should still show placeholder — stale fetch did not commit
      expect(screen.getByText('검사를 실행하세요.')).toBeInTheDocument();
      expect(screen.queryByText('마지막 검사:', { exact: false })).not.toBeInTheDocument();
    });
  });
});
