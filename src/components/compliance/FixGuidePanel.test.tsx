import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ThemeProvider } from '@vapor-ui/core';
import { FixGuidePanel } from './FixGuidePanel';
import type { ComplianceGate } from './mockReport';

type FixGuide = ComplianceGate['fixGuide'];

const EMPTY_FIX_GUIDE: FixGuide = { steps: [] };

const STEPS_FIX_GUIDE: FixGuide = {
  steps: [
    { step: 1, description: 'Button 을 import 합니다.' },
    { step: 2, description: 'native <button> 를 교체합니다.' },
    { step: 3, description: 'Props 를 Vapor API 에 맞게 수정합니다.' },
  ],
};

const WITH_DOC_LINK: FixGuide = {
  steps: [{ step: 1, description: 'Button 을 import 합니다.' }],
  docLink: 'https://vapor-ui.io/docs/components/button',
};

const WITHOUT_DOC_LINK: FixGuide = {
  steps: [{ step: 1, description: 'Button 을 import 합니다.' }],
};

function renderWithTheme(ui: React.ReactElement) {
  return render(<ThemeProvider defaultTheme="light">{ui}</ThemeProvider>);
}

describe('FixGuidePanel', () => {
  it('steps 가 없으면 빈 상태 메시지를 렌더한다', () => {
    renderWithTheme(<FixGuidePanel fixGuide={EMPTY_FIX_GUIDE} />);
    expect(screen.getByText('수정 가이드가 필요 없습니다. ✓')).toBeInTheDocument();
  });

  it('N 개의 step 이 N 개의 li 로 렌더된다', () => {
    renderWithTheme(<FixGuidePanel fixGuide={STEPS_FIX_GUIDE} />);
    const list = screen.getByRole('list', { name: '수정 단계' });
    const items = list.querySelectorAll('li');
    expect(items).toHaveLength(3);
  });

  it('step 번호 버블이 순서대로 렌더된다', () => {
    renderWithTheme(<FixGuidePanel fixGuide={STEPS_FIX_GUIDE} />);
    const list = screen.getByRole('list', { name: '수정 단계' });
    const bubbles = list.querySelectorAll('li span[aria-hidden="true"]');
    expect(bubbles[0]).toHaveTextContent('1');
    expect(bubbles[1]).toHaveTextContent('2');
    expect(bubbles[2]).toHaveTextContent('3');
  });

  it('각 step 의 description 텍스트가 표시된다', () => {
    renderWithTheme(<FixGuidePanel fixGuide={STEPS_FIX_GUIDE} />);
    expect(screen.getByText('Button 을 import 합니다.')).toBeInTheDocument();
    expect(screen.getByText('native <button> 를 교체합니다.')).toBeInTheDocument();
    expect(screen.getByText('Props 를 Vapor API 에 맞게 수정합니다.')).toBeInTheDocument();
  });

  it('docLink 가 있으면 올바른 href, target, rel 을 가진 앵커가 렌더된다', () => {
    renderWithTheme(<FixGuidePanel fixGuide={WITH_DOC_LINK} />);
    const link = screen.getByRole('link', { name: /Vapor 공식 문서 열기/ });
    expect(link).toHaveAttribute('href', 'https://vapor-ui.io/docs/components/button');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(link).toHaveTextContent('https://vapor-ui.io/docs/components/button');
  });

  it('docLink 가 없으면 앵커 엘리먼트가 렌더되지 않는다', () => {
    renderWithTheme(<FixGuidePanel fixGuide={WITHOUT_DOC_LINK} />);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });
});
