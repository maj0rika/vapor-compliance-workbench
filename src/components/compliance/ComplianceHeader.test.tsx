import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ThemeProvider } from '@vapor-ui/core';
import { ComplianceHeader } from './ComplianceHeader';

function renderWithTheme(ui: React.ReactElement) {
  return render(<ThemeProvider defaultTheme="light">{ui}</ThemeProvider>);
}

describe('ComplianceHeader', () => {
  it('isRunning=true 이면 실행 버튼이 비활성화되고 레이블이 "검사 중…"이다', () => {
    renderWithTheme(<ComplianceHeader onRun={vi.fn()} onReset={vi.fn()} isRunning={true} />);
    const btn = screen.getByTestId('compliance-action-run');
    expect(btn).toBeDisabled();
    expect(btn).toHaveTextContent('검사 중…');
  });

  it('isRunning=false 이면 실행 버튼이 활성화되고 레이블이 "검사 실행"이다', () => {
    renderWithTheme(<ComplianceHeader onRun={vi.fn()} onReset={vi.fn()} isRunning={false} />);
    const btn = screen.getByTestId('compliance-action-run');
    expect(btn).not.toBeDisabled();
    expect(btn).toHaveTextContent('검사 실행');
  });

  it('실행 버튼 클릭 시 onRun 이 정확히 한 번 호출된다', () => {
    const onRun = vi.fn();
    renderWithTheme(<ComplianceHeader onRun={onRun} onReset={vi.fn()} />);
    const btn = screen.getByTestId('compliance-action-run');
    expect(btn).not.toBeDisabled();
    fireEvent.click(btn);
    expect(onRun).toHaveBeenCalledTimes(1);
  });

  it('초기화 버튼("리포트 초기화") 클릭 시 onReset 이 정확히 한 번 호출된다', () => {
    const onReset = vi.fn();
    renderWithTheme(<ComplianceHeader onRun={vi.fn()} onReset={onReset} />);
    fireEvent.click(screen.getByTestId('compliance-action-reset'));
    expect(onReset).toHaveBeenCalledTimes(1);
  });
});
