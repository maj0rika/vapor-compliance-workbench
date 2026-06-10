import { describe, expect, it, vi } from 'vitest';
import { render, screen, within, fireEvent } from '@testing-library/react';
import { ThemeProvider } from '@vapor-ui/core';
import { ComplianceChecklist } from './ComplianceChecklist';
import type { ComplianceGate } from './mockReport';

const PASS_GATE: ComplianceGate = {
  id: 'layout',
  name: '레이아웃 품질',
  status: 'PASS',
  issueCount: 3,
  evidence: [],
  fixGuide: { steps: [] },
};

const WARN_GATE: ComplianceGate = {
  id: 'token-style',
  name: '토큰 & 스타일',
  status: 'WARN',
  issueCount: 2,
  evidence: [],
  fixGuide: { steps: [] },
};

const FAIL_GATE: ComplianceGate = {
  id: 'vapor-components',
  name: 'Vapor 컴포넌트 사용',
  status: 'FAIL',
  issueCount: 4,
  evidence: [],
  fixGuide: { steps: [] },
};

const PASS_GATE_ZERO: ComplianceGate = {
  id: 'responsive-theme',
  name: '반응형 & 테마',
  status: 'PASS',
  issueCount: 0,
  evidence: [],
  fixGuide: { steps: [] },
};

function renderWithTheme(ui: React.ReactElement) {
  return render(<ThemeProvider defaultTheme="light">{ui}</ThemeProvider>);
}

describe('ComplianceChecklist', () => {
  it('PASS gate renders badge text 통과 and subtitle 검증 항목 N건 when issueCount > 0', () => {
    renderWithTheme(
      <ComplianceChecklist
        gates={[PASS_GATE]}
        selectedGateId={null}
        onSelectGate={vi.fn()}
      />,
    );
    const item = screen.getByTestId('compliance-gate-layout');
    expect(within(item).getByText('통과')).toBeInTheDocument();
    expect(within(item).getByText('검증 항목 3건')).toBeInTheDocument();
  });

  it('WARN gate renders badge text 경고 and subtitle 확인 필요 N건', () => {
    renderWithTheme(
      <ComplianceChecklist
        gates={[WARN_GATE]}
        selectedGateId={null}
        onSelectGate={vi.fn()}
      />,
    );
    const item = screen.getByTestId('compliance-gate-token-style');
    expect(within(item).getByText('경고')).toBeInTheDocument();
    expect(within(item).getByText('확인 필요 2건')).toBeInTheDocument();
  });

  it('FAIL gate renders badge text 실패 and subtitle 이슈 N건 with no 발견 suffix', () => {
    renderWithTheme(
      <ComplianceChecklist
        gates={[FAIL_GATE]}
        selectedGateId={null}
        onSelectGate={vi.fn()}
      />,
    );
    const item = screen.getByTestId('compliance-gate-vapor-components');
    expect(within(item).getByText('실패')).toBeInTheDocument();
    expect(within(item).getByText('이슈 4건')).toBeInTheDocument();
    expect(within(item).queryByText(/발견/)).toBeNull();
  });

  it('gate with issueCount === 0 renders no subtitle element', () => {
    renderWithTheme(
      <ComplianceChecklist
        gates={[PASS_GATE_ZERO]}
        selectedGateId={null}
        onSelectGate={vi.fn()}
      />,
    );
    const item = screen.getByTestId('compliance-gate-responsive-theme');
    expect(within(item).queryByText(/건/)).toBeNull();
  });

  it('selected gate has aria-selected=true on the li', () => {
    renderWithTheme(
      <ComplianceChecklist
        gates={[PASS_GATE, WARN_GATE]}
        selectedGateId="layout"
        onSelectGate={vi.fn()}
      />,
    );
    const selected = screen.getByTestId('compliance-gate-layout');
    expect(selected).toHaveAttribute('aria-selected', 'true');
  });

  it('unselected gate has aria-selected=false', () => {
    renderWithTheme(
      <ComplianceChecklist
        gates={[PASS_GATE, WARN_GATE]}
        selectedGateId="layout"
        onSelectGate={vi.fn()}
      />,
    );
    const unselected = screen.getByTestId('compliance-gate-token-style');
    expect(unselected).toHaveAttribute('aria-selected', 'false');
  });

  it('clicking a gate calls onSelectGate with the gate id', () => {
    const onSelectGate = vi.fn();
    renderWithTheme(
      <ComplianceChecklist
        gates={[PASS_GATE, WARN_GATE]}
        selectedGateId={null}
        onSelectGate={onSelectGate}
      />,
    );
    fireEvent.click(screen.getByTestId('compliance-gate-token-style'));
    expect(onSelectGate).toHaveBeenCalledOnce();
    expect(onSelectGate).toHaveBeenCalledWith('token-style');
  });

  it('pressing Enter on a focused gate calls onSelectGate with the gate id', () => {
    const onSelectGate = vi.fn();
    renderWithTheme(
      <ComplianceChecklist
        gates={[FAIL_GATE]}
        selectedGateId={null}
        onSelectGate={onSelectGate}
      />,
    );
    const item = screen.getByTestId('compliance-gate-vapor-components');
    fireEvent.keyDown(item, { key: 'Enter' });
    expect(onSelectGate).toHaveBeenCalledOnce();
    expect(onSelectGate).toHaveBeenCalledWith('vapor-components');
  });

  it('pressing Space on a focused gate calls onSelectGate with the gate id', () => {
    const onSelectGate = vi.fn();
    renderWithTheme(
      <ComplianceChecklist
        gates={[FAIL_GATE]}
        selectedGateId={null}
        onSelectGate={onSelectGate}
      />,
    );
    const item = screen.getByTestId('compliance-gate-vapor-components');
    fireEvent.keyDown(item, { key: ' ' });
    expect(onSelectGate).toHaveBeenCalledOnce();
    expect(onSelectGate).toHaveBeenCalledWith('vapor-components');
  });

  it('data-testid compliance-gate-{id} is present on each li', () => {
    renderWithTheme(
      <ComplianceChecklist
        gates={[PASS_GATE, WARN_GATE, FAIL_GATE]}
        selectedGateId={null}
        onSelectGate={vi.fn()}
      />,
    );
    expect(screen.getByTestId('compliance-gate-layout')).toBeInTheDocument();
    expect(screen.getByTestId('compliance-gate-token-style')).toBeInTheDocument();
    expect(screen.getByTestId('compliance-gate-vapor-components')).toBeInTheDocument();
  });
});
