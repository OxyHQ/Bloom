export type TTabBarItem = {
  key: string;
  label: string;
  icon: string;
};

export type TIosTabBarProps = {
  items: readonly TTabBarItem[];
  selectedIndex: number;
  onSelect: (index: number) => void;
  onCreate: () => void;
  bottomInset: number;
  searchPlaceholder?: string;
};
