import React from 'react';
import { EmptyState, SectionCard } from './ui';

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
      <SectionCard padding="sm" className="px-4 py-3.5">
        <div className="text-xs font-medium text-ink-muted">{sectionLabel}</div>
        <h1 className="text-lg font-extrabold text-ink-primary tracking-tight mt-0.5">
          {title}
        </h1>
      </SectionCard>

      <EmptyState
        icon={icon}
        title={title}
        description={description}
      />
    </div>
  );
};
