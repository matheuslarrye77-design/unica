import { PageFrame } from '@/components/shell/PageFrame';
import { type FC } from 'react';

export const FeedbacksChatPage: FC = () => (
  <PageFrame bleed>
    <iframe title="Feedbacks" src="/feedbacks.html?v=21" className="block h-full w-full border-0 bg-white" />
  </PageFrame>
);
