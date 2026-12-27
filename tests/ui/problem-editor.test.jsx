import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { ProblemEditor } from '../../src/ui/ProblemEditor.jsx';
import { ThemeProvider } from '../../src/ui/shared/ThemeContext.jsx';
import { createSampleMm1Model } from '../../src/App.jsx';

const model = { ...createSampleMm1Model(), id: 'm1' };

const setup = (m = model) => {
  const setField = vi.fn();
  render(<ThemeProvider><ProblemEditor model={m} setField={setField} /></ThemeProvider>);
  return setField;
};

describe('ProblemEditor', () => {
  it('saves the question into model.problem', () => {
    const setField = setup();
    fireEvent.change(screen.getByLabelText('The question this model explores'), { target: { value: 'Can we cope?' } });
    expect(setField).toHaveBeenCalledWith('problem', { question: 'Can we cope?' });
  });

  it('clears the whole problem when nothing is left, so viewers get the plain page', () => {
    const setField = setup({ ...model, problem: { question: 'x' } });
    fireEvent.change(screen.getByLabelText('The question this model explores'), { target: { value: '' } });
    expect(setField).toHaveBeenCalledWith('problem', null);
  });

  it('adds an outcome', () => {
    const setField = setup({ ...model, problem: { question: 'x' } });
    fireEvent.click(screen.getByRole('button', { name: '+ Add an outcome' }));
    expect(setField).toHaveBeenCalledWith('problem', { question: 'x', measures: [{ label: '', kind: 'within', limit: 240 }] });
  });

  it('builds a setting from every row ticked, with a range around today\'s value', () => {
    const setField = setup({ ...model, problem: { question: 'x' } });
    fireEvent.click(screen.getByRole('button', { name: '+ Add a setting' }));
    fireEvent.change(screen.getByLabelText('Filter settings'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Tick all shown' }));
    fireEvent.change(screen.getByLabelText('Name for this setting'), { target: { value: 'Staff' } });
    fireEvent.click(screen.getByRole('button', { name: /^Add setting/ }));
    const [, value] = setField.mock.calls.at(-1);
    expect(value.levers).toHaveLength(1);
    expect(value.levers[0].label).toBe('Staff');
    expect(value.levers[0].paths.length).toBeGreaterThan(0);
    expect(value.levers[0].max).toBeGreaterThan(value.levers[0].min);
  });
});
