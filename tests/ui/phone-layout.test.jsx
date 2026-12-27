import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ModelTabBar } from '../../src/ui/ModelTabBar.jsx';
import { ModelDetailHeader } from '../../src/ui/ModelDetailHeader.jsx';
import { ModelHealthPanel } from '../../src/ui/ModelHealthPanel.jsx';
import { IdleToolbar } from '../../src/ui/execute/RunToolbars.jsx';
import { useViewport } from '../../src/ui/shared/hooks.js';
import { InfoBox } from '../../src/ui/shared/components.jsx';

const setWidth = px => Object.defineProperty(document.documentElement, 'clientWidth', { value: px, configurable: true });

describe('phone layout (412px)', () => {
  beforeEach(() => setWidth(412));
  afterEach(() => { delete document.documentElement.clientWidth; });

  const modes = ['overview', 'design', 'execute', 'results', 'access', 'versions'].map(id => ({
    id, label: { execute: 'Run' }[id] || id[0].toUpperCase() + id.slice(1), primaryTab: id === 'design' ? 'visual' : id, tabs: [id],
  }));
  const tabs = [
    { id: 'visual', label: 'Draw' }, { id: 'ai', label: 'Describe' },
    { id: 'entities', label: 'Entity Types' }, { id: 'queues', label: 'Queues' }, { id: 'evidence', label: 'Evidence' },
  ];
  const nav = (tab, setTab) => render(
    <ModelTabBar tab={tab} setTab={setTab} DISPLAY_MODES={modes} activeMode={modes[1]} visibleSelectableTabs={tabs}
      validation={{ errors: [], warnings: [] }} tabIssueCounts={{ queues: { errors: 2, warnings: 0 } }}
      isCompactLayout={false} showMoreTabs={false} setShowMoreTabs={vi.fn()} />
  );

  it('shows four tabs and keeps Access and Versions out of the row', () => {
    nav('visual', vi.fn());
    const row = screen.getByRole('navigation', { name: /mobile model workflow/i });
    expect(within(row).getAllByRole('button').map(b => b.textContent)).toEqual(['Overview', 'Design', 'Run', 'Results']);
  });

  it('names the open Design section and switches to another from the sheet', () => {
    const setTab = vi.fn();
    nav('entities', setTab);
    const switcher = screen.getByRole('button', { name: /design section: entity types/i });
    expect(screen.queryByRole('button', { name: /^evidence$/i })).toBeNull();
    fireEvent.click(switcher);
    const sheet = screen.getByTestId('phone-section-switcher');
    expect(within(sheet).getByLabelText('2 errors')).toBeInTheDocument();
    fireEvent.click(within(sheet).getByRole('button', { name: /^evidence$/i }));
    expect(setTab).toHaveBeenCalledWith('evidence');
    expect(screen.queryByTestId('phone-section-switcher')).toBeNull();
  });

  const header = props => render(
    <ModelDetailHeader model={{ name: 'Clinic', visibility: 'private' }} tab="overview" isOwner canEdit
      setDiscardConfirm={vi.fn()} onBack={vi.fn()} onUndo={vi.fn()} onRedo={vi.fn()} onSave={vi.fn()} onDiscard={vi.fn()}
      onOpenTab={vi.fn()} onOpenAssistant={vi.fn()} onHelpOpen={vi.fn()} {...props} />
  );

  it('offers Save only when there is something to save', () => {
    const { unmount } = header({ dirty: false });
    expect(screen.queryByRole('button', { name: 'Save model' })).toBeNull();
    unmount();
    const onSave = vi.fn();
    header({ dirty: true, onSave });
    expect(screen.getByRole('status')).toHaveTextContent('Unsaved changes');
    fireEvent.click(screen.getByRole('button', { name: 'Save model' }));
    expect(onSave).toHaveBeenCalled();
  });

  it('shows Undo in the header once there is something to undo', () => {
    const { unmount } = header({ canUndo: false });
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    unmount();
    const onUndo = vi.fn();
    header({ canUndo: true, onUndo });
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(onUndo).toHaveBeenCalled();
  });

  it('asks before discarding, and only discards on the confirm', () => {
    const onDiscard = vi.fn(); const setDiscardConfirm = vi.fn();
    const { unmount } = header({ dirty: true, onDiscard, setDiscardConfirm });
    fireEvent.click(screen.getByRole('button', { name: /more model actions/i }));
    fireEvent.click(screen.getByRole('button', { name: /discard changes/i }));
    expect(setDiscardConfirm).toHaveBeenLastCalledWith(true);
    expect(onDiscard).not.toHaveBeenCalled();
    unmount();
    header({ dirty: true, discardConfirm: true, onDiscard, setDiscardConfirm });
    fireEvent.click(screen.getByRole('button', { name: /more model actions/i }));
    fireEvent.click(screen.getByRole('button', { name: /confirm discard/i }));
    expect(onDiscard).toHaveBeenCalled();
  });

  it('keeps the full message and Retry when a save fails', () => {
    header({ dirty: true, saveError: 'offline' });
    expect(screen.getByRole('alert')).toHaveTextContent(/couldn't be saved/i);
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });

  it('reaches Access, Versions and Help from the menu', () => {
    const onOpenTab = vi.fn(); const onHelpOpen = vi.fn();
    header({ onOpenTab, onHelpOpen });
    const open = () => fireEvent.click(screen.getByRole('button', { name: /more model actions/i }));
    open(); fireEvent.click(screen.getByRole('button', { name: /^access/i }));
    open(); fireEvent.click(screen.getByRole('button', { name: /^versions$/i }));
    open(); fireEvent.click(screen.getByRole('button', { name: /^help$/i }));
    expect(onOpenTab.mock.calls).toEqual([['access'], ['versions']]);
    expect(onHelpOpen).toHaveBeenCalled();
  });

  it('puts the main run actions in the bar and the rest in the sheet', () => {
    render(<IdleToolbar phone settings={{ replications: 3, terminationMode: 'time', maxSimTime: 480, seed: 1, warmupPeriod: 0 }}
      auto={<button>Auto Run</button>} batch={<button>Batch Run</button>} step={<button>Step</button>}
      reset={<button>Reset</button>} setup={<button>Setup</button>} pause={<button>Pause when</button>} />);
    const bar = screen.getByRole('toolbar', { name: 'Run controls' });
    expect(within(bar).getAllByRole('button')).toHaveLength(4);
    fireEvent.click(screen.getByRole('button', { name: /more run controls/i }));
    const sheet = screen.getByTestId('phone-run-controls');
    fireEvent.click(within(sheet).getByRole('button', { name: 'Pause when' }));
    expect(screen.getByTestId('phone-run-controls')).toBeInTheDocument();
    act(() => { fireEvent.click(within(sheet).getByRole('button', { name: 'Reset' })); });
    expect(screen.queryByTestId('phone-run-controls')).toBeNull();
  });

  it('shows model health as one line, or not at all when it is clean', () => {
    const setTab = vi.fn();
    const { rerender, container } = render(<ModelHealthPanel validation={{ errors: [], warnings: [{}] }} setTab={setTab} />);
    fireEvent.click(screen.getByRole('button', { name: /1 warning to check/i }));
    expect(setTab).toHaveBeenCalledWith('validate');
    rerender(<ModelHealthPanel validation={{ errors: [], warnings: [] }} setTab={setTab} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('folds help boxes but never folds messages about the model', () => {
    render(<><InfoBox help color="#888888">Explains queues</InfoBox><InfoBox color="#ff0000">Something is wrong</InfoBox></>);
    expect(screen.getByText('Explains queues').closest('details')).not.toHaveAttribute('open');
    expect(screen.getByText('Something is wrong').closest('details')).toBeNull();
  });
});

describe('phone turned sideways', () => {
  const setScreen = (width, height) => {
    Object.defineProperty(window.screen, 'width', { value: width, configurable: true });
    Object.defineProperty(window.screen, 'height', { value: height, configurable: true });
  };
  const Probe = () => { const v = useViewport(); return <p>{v.isMobile ? 'phone' : v.isCompact ? 'tablet' : 'desktop'}</p>; };
  afterEach(() => {
    delete window.screen.width; delete window.screen.height;
    delete document.documentElement.clientWidth;
  });

  it('keeps the phone layout in landscape', () => {
    setScreen(915, 412); setWidth(863);
    render(<Probe />);
    expect(screen.getByText('phone')).toBeTruthy();
  });

  it('leaves tablets and desktops alone', () => {
    setScreen(1024, 768); setWidth(1000);
    render(<Probe />);
    expect(screen.getByText('tablet')).toBeTruthy();
  });
});
