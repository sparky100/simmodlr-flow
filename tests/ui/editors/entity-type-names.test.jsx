import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { EntityTypeEditor } from '../../../src/ui/editors/index.jsx';
import { findNameClash } from '../../../src/model/entityTypeNames.js';
import { validateModel } from '../../../src/engine/validation.js';

if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {};

const types = [
  { id: 'a', name: 'Customer', role: 'customer', attrDefs: [] },
  { id: 'b', name: 'Priority Customer', role: 'customer', attrDefs: [] },
];

describe('entity type names are unique', () => {
  it('findNameClash ignores case and spaces, and the type being renamed', () => {
    expect(findNameClash(types, ' priority customer ', 'a')?.id).toBe('b');
    expect(findNameClash(types, 'Priority Customer', 'b')).toBeUndefined();
    expect(findNameClash(types, '', 'a')).toBeUndefined();
  });

  it('typing a name another type has is refused, with a message', () => {
    const onChange = vi.fn();
    render(<EntityTypeEditor types={types} onChange={onChange} />);
    const input = screen.getByDisplayValue('Customer');
    fireEvent.change(input, { target: { value: 'priority customer' } });
    fireEvent.blur(input);
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toMatch(/already an entity type called/);
    expect(screen.getByDisplayValue('Customer')).toBeTruthy();
  });

  it('a different name is accepted', () => {
    const onChange = vi.fn();
    render(<EntityTypeEditor types={types} onChange={onChange} />);
    const input = screen.getByDisplayValue('Customer');
    fireEvent.change(input, { target: { value: 'Visitor' } });
    fireEvent.blur(input);
    expect(onChange.mock.calls[0][0][0].name).toBe('Visitor');
  });

  it('a saved model that already has two with one name still validates, with a clear message', () => {
    const dup = [...types, { id: 'c', name: 'Priority Customer', role: 'customer', attrDefs: [] }];
    const v = validateModel({ name: 'x', entityTypes: dup, queues: [], bEvents: [], cEvents: [] });
    const e = v.errors.find(x => x.code === 'V1');
    expect(e.message).toMatch(/Two entity types are called 'Priority Customer'/);
  });
});
