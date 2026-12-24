import type { ReactNode } from 'react';
import { ONBOARDING_STEPS, stepNumber, type OnboardingStep } from '../../state/session';
import { FlowScreen, Text } from '../../ui';
import { StepStrip } from './StepStrip';

export interface StepScreenProps {
  step: OnboardingStep;
  title: string;
  /** Sits right under the ridge strip, edge to edge. */
  cover?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}

/** One step of the first run: the native header counts the steps, the ridge strip shows them. */
export function StepScreen({ step, title, cover, children, footer }: StepScreenProps) {
  const n = stepNumber(step);
  const total = ONBOARDING_STEPS.length;
  return (
    <FlowScreen
      title={`Step ${n} of ${total}`}
      top={
        <>
          <StepStrip step={n} total={total} />
          {cover}
        </>
      }
      footer={footer}
    >
      <Text variant="title1" accessibilityRole="header">
        {title}
      </Text>
      {children}
    </FlowScreen>
  );
}
