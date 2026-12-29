import React from 'react';
import { EmptyState } from './ui';
import { PageHeaderBanner } from './PageHeaderBanner';

interface PlaceholderTabViewProps {
  sectionLabel: string;
  title: string;
  description: string;
  icon: React.ReactNode;
}

export const PlaceholderTabView: React.FC<PlaceholderTabViewProps> = ({
  sectionLabel,
  title,
  description,
  icon,
}) => {
  return (
    <div className="space-y-5">
      <PageHeaderBanner
        section={sectionLabel}
        tab={title}
        tone="amber"
        title={title}
        description={description}
      />

      <EmptyState
        icon={icon}
        title={title}
        description={description}
      />
    </div>
  );
};
