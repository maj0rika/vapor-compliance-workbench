import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ThemeProvider } from '@vapor-ui/core';
import { EvidencePanel } from './EvidencePanel';
import type { Evidence } from './mockReport';

function renderWithTheme(ui: React.ReactElement) {
  return render(<ThemeProvider defaultTheme="light">{ui}</ThemeProvider>);
}

const WITH_LOCATION: Evidence = {
  file: 'src/components/chat/MessageBubble.tsx',
  line: 42,
  snippet: '<button onClick={...}>전송</button>',
};

const WITHOUT_LOCATION: Evidence = {
  file: '',
  line: 0,
  snippet: 'README에 라이선스 섹션이 포함되어 있습니다.',
};

describe('EvidencePanel', () => {
  it('빈 배열이면 이슈 없음 메시지를 렌더한다', () => {
    renderWithTheme(<EvidencePanel evidence={[]} />);
    expect(screen.getByText('이슈가 없습니다. ✓')).toBeInTheDocument();
  });

  it('location이 있는 evidence는 파일 칩과 줄 번호 칩을 렌더한다', () => {
    renderWithTheme(<EvidencePanel evidence={[WITH_LOCATION]} />);
    expect(
      screen.getByText('src/components/chat/MessageBubble.tsx'),
    ).toBeInTheDocument();
    expect(screen.getByText('L:42')).toBeInTheDocument();
  });

  it('location이 있는 evidence는 pre>code 블록 안에 스니펫을 렌더한다', () => {
    renderWithTheme(<EvidencePanel evidence={[WITH_LOCATION]} />);
    const code = screen.getByText('<button onClick={...}>전송</button>');
    expect(code.tagName).toBe('CODE');
    expect(code.closest('pre')).not.toBeNull();
  });

  it('location이 없는 informational evidence는 스니펫만 렌더하고 파일/줄 칩이 없다', () => {
    const { container } = renderWithTheme(
      <EvidencePanel evidence={[WITHOUT_LOCATION]} />,
    );
    expect(
      screen.getByText('README에 라이선스 섹션이 포함되어 있습니다.'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/^L:/)).toBeNull();
    // informational 분기는 파일 칩/코드 블록을 렌더하지 않는다 (font-mono 요소 부재).
    expect(container.querySelector('.font-mono')).toBeNull();
  });
});
