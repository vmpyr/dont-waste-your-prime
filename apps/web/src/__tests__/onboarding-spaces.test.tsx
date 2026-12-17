import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StepSpaces, type StepSpacesValue } from '../features/onboarding/steps/StepSpaces.tsx';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const initial: StepSpacesValue = {
  birthdays: true,
  personal: true,
  goal: false,
  goalName: '',
  projects: [],
  weeklyTargetMin: 300,
};

function Harness() {
  const [value, setValue] = useState(initial);
  return <StepSpaces value={value} onChange={setValue} />;
}

afterEach(cleanup);

describe('starter spaces step', () => {
  it('toggles each starter space by clicking its card', () => {
    render(<Harness />);
    const [birthdays, personal, goal] = screen.getAllByRole('checkbox') as HTMLInputElement[];
    expect([birthdays?.checked, personal?.checked, goal?.checked]).toEqual([true, true, false]);

    fireEvent.click(screen.getByText('step.spaces.birthdays'));
    fireEvent.click(screen.getByText('step.spaces.personal'));
    fireEvent.click(screen.getByText('step.spaces.goal'));

    expect([birthdays?.checked, personal?.checked, goal?.checked]).toEqual([false, false, true]);
  });

  it('shows the goal fields only when the goal is selected', () => {
    render(<Harness />);
    expect(screen.queryByPlaceholderText('step.spaces.goalPlaceholder')).toBeNull();
    fireEvent.click(screen.getByText('step.spaces.goal'));
    expect(screen.getByPlaceholderText('step.spaces.goalPlaceholder')).toBeTruthy();
  });
});
