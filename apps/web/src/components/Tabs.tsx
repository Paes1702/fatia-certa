import { ReactNode, useState } from 'react';

interface TabsProps {
  tabs: { label: string; content: ReactNode }[];
  /** When set and matching one of the tab labels, the tabs start on that tab instead of index 0. */
  initialTabLabel?: string;
}

export function Tabs({ tabs, initialTabLabel }: TabsProps) {
  const initialIndex = initialTabLabel ? tabs.findIndex((tab) => tab.label === initialTabLabel) : -1;
  const [active, setActive] = useState(initialIndex >= 0 ? initialIndex : 0);
  return (
    <div>
      <div className="flex border-b mb-4">
        {tabs.map((tab, i) => (
          <button
            key={tab.label}
            onClick={() => setActive(i)}
            className={`px-4 py-2 text-sm ${i === active ? 'border-b-2 border-blue-600 font-medium' : 'text-gray-500'}`}
          >
            {tab.label}
          </button>
        ))}
      </div>
      {tabs[active].content}
    </div>
  );
}
