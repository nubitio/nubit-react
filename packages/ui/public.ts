// @nubitio/ui — visual primitives facade.
// Static design tokens ship inside dist/style.css; theme-dependent color
// tokens load at runtime via ThemeProvider (dist/themes/nb-theme-*.css).
import './theme/styles/tokens.scss';
import './theme/styles/nubit.scss';
import './foundations/base.scss';
import './foundations/scrollbars.scss';

export { Avatar, getAvatarInitials, getAvatarHue } from './Avatar';
export type { AvatarProps, AvatarShape, AvatarSize } from './Avatar';
export { AppDialog } from './AppDialog';
export type { AppDialogProps } from './AppDialog';
export { ConfirmDialog } from './ConfirmDialog';
export type { ConfirmDialogProps } from './ConfirmDialog';
export { AppToolbar } from './AppToolbar';
export type { AppToolbarProps } from './AppToolbar';
export { Button, ButtonLink, IconButton } from './Button';
export type {
  ButtonLinkProps,
  ButtonProps,
  ButtonSize,
  ButtonVariant,
  IconButtonProps,
} from './Button';
export { QuantityStepper } from './QuantityStepper';
export type { QuantityStepperProps } from './QuantityStepper';
export { Card } from './Card';
export type { CardProps, CardVariant } from './Card';
export { FormField, SelectField, TextAreaField, TextField } from './FormControls';
export type {
  FormFieldProps,
  SelectFieldProps,
  TextAreaFieldProps,
  TextFieldProps,
} from './FormControls';
export { FileDropzone } from './FileDropzone';
export type { FileDropzoneLabels, FileDropzoneProps, FileDropzoneValue } from './FileDropzone';
export { AppDropdown } from './AppDropdown';
export type {
  AppDropdownMenuWidth,
  AppDropdownOption,
  AppDropdownProps,
  AppDropdownVariant,
} from './AppDropdown';
export { SearchableAppDropdown } from './SearchableAppDropdown';
export type { SearchableAppDropdownProps } from './SearchableAppDropdown';
export { ThemeProvider, ThemeContext, useTheme } from './theme/ThemeProvider';
export type {
  ThemeProviderProps,
  ThemeContextValue,
  Theme,
  ThemeMode,
} from './theme/ThemeProvider';
export { ThemeSwitcher } from './theme/ThemeSwitcher';
export type { ThemeSwitcherProps } from './theme/ThemeSwitcher';
export { DensityProvider, DensityContext, useDensity } from './theme/DensityProvider';
export type { DensityContextValue, Density } from './theme/DensityProvider';
export { useAccentColor, ACCENT_PRESETS } from './theme/useAccentColor';
export type { AccentPreset } from './theme/useAccentColor';
export { SettingsPanel } from './SettingsPanel';
export type { SettingsPanelProps } from './SettingsPanel';
export { FeatureGate } from './FeatureGate';
export type { FeatureGateProps } from './FeatureGate';
export { Badge } from './Badge';
export type { BadgeProps, BadgeVariant, BadgeSize } from './Badge';
export { Skeleton } from './Skeleton';
export type { SkeletonProps } from './Skeleton';
export { EmptyState } from './EmptyState';
export type { EmptyStateProps } from './EmptyState';
export { Chip } from './Chip';
export type { ChipProps } from './Chip';
export { Toggle } from './Toggle';
export type { ToggleProps } from './Toggle';
export { StatCard } from './StatCard';
export type { StatCardProps } from './StatCard';
export { KpiMetricRow } from './KpiMetricRow';
export type {
  KpiMetricDensity,
  KpiMetricItem,
  KpiMetricLayout,
  KpiMetricRowProps,
  KpiMetricTone,
} from './KpiMetricRow';
export { SegmentedControl } from './SegmentedControl';
export type { SegmentedControlOption, SegmentedControlProps } from './SegmentedControl';
export { FilterPanel } from './FilterPanel';
export type {
  FilterPanelCategorySection,
  FilterPanelChipOption,
  FilterPanelDensity,
  FilterPanelLayout,
  FilterPanelProps,
  FilterPanelStatusSection,
} from './FilterPanel';
export { ScopeTabs } from './ScopeTabs';
export type { ScopeTabOption, ScopeTabsDensity, ScopeTabsProps } from './ScopeTabs';
export { OperationCardGrid } from './OperationCardGrid';
export type {
  OperationCardAccent,
  OperationCardGridProps,
  OperationCardItem,
} from './OperationCardGrid';
export { HubPanel } from './HubPanel';
export type { HubPanelProps, HubPanelVariant } from './HubPanel';
export { ContextMenu } from './ContextMenu';
export type { ContextMenuProps, ContextMenuItem } from './ContextMenu';
export { CollapsibleSection } from './CollapsibleSection';
export type { CollapsibleSectionProps } from './CollapsibleSection';
export { DatePicker } from './DatePicker';
export type { DatePickerProps } from './DatePicker';
export { DateRangePicker } from './DateRangePicker';
export type { DateRangePickerProps } from './DateRangePicker';
export { Popover } from './Popover';
export type { PopoverProps, PopoverAlign } from './Popover';
export { useFloatingPanel } from './useFloatingPanel';
export type { UseFloatingPanelOptions, UseFloatingPanelResult } from './useFloatingPanel';
export { Drawer } from './Drawer';
export type { DrawerProps, DrawerSide } from './Drawer';
export { Timeline, TimelineItem } from './Timeline';
export type {
  TimelineProps,
  TimelineItemProps,
  TimelineVariant,
  TimelineOrientation,
  TimelineItemStatus,
  TimelineItemTone,
} from './Timeline';
export { UiStringsProvider, useUiStrings, EN_UI_STRINGS, ES_UI_STRINGS } from './UiStrings';
export type { UiStrings, UiStringsProviderProps } from './UiStrings';

export { Page } from './Page';
export type { PageProps } from './Page';
export { PageHeader } from './PageHeader';
export type { PageHeaderProps, PageHeaderBreadcrumb, PageHeaderBadge } from './PageHeader';
export { Stack } from './Stack';
export type { StackProps } from './Stack';
export { Row } from './Row';
export type { RowProps } from './Row';
export { Cluster } from './Cluster';
export type { ClusterProps } from './Cluster';
export { Grid } from './Grid';
export type { GridProps, GridCols } from './Grid';
export { Col } from './Col';
export type { ColProps } from './Col';
export { Section } from './Section';
export type { SectionProps } from './Section';
export { FormLayout } from './FormLayout';
export type { FormLayoutProps, FormLayoutVariant } from './FormLayout';
export { FormActions } from './FormActions';
export type { FormActionsProps } from './FormActions';
export { Alert } from './Alert';
export type { AlertProps, AlertTone } from './Alert';
export { DescriptionList } from './DescriptionList';
export type { DescriptionListProps, DescriptionListItem } from './DescriptionList';
export { Code } from './Code';
export type { CodeProps } from './Code';
export { Text } from './Text';
export type { TextProps, TextTone } from './Text';
export type { SpaceScale, ColSpan, FlexAlign, FlexJustify } from './layoutUtils';

export { DataTable } from './DataTable';
export type {
  DataTableProps,
  DataTableColumn,
  DataTableColumnAlign,
  DataTableVariant,
} from './DataTable';
export { Pagination } from './Pagination';
export type { PaginationProps } from './Pagination';
export { RowActions } from './RowActions';
export type { RowActionsProps } from './RowActions';
export { useConfirm } from './useConfirm';
export type { ConfirmRequest } from './useConfirm';

export { Checkbox } from './Checkbox';
export type { CheckboxProps } from './Checkbox';
export { RadioGroup } from './RadioGroup';
export type { RadioGroupProps, RadioGroupOption } from './RadioGroup';
export { Tabs } from './Tabs';
export type { TabsProps, TabsItem } from './Tabs';
export { Spinner } from './Spinner';
export type { SpinnerProps } from './Spinner';
export { Progress } from './Progress';
export type { ProgressProps } from './Progress';
export { Combobox, MultiSelect } from './Combobox';
export type { ComboboxProps, ComboboxOption, MultiSelectProps } from './Combobox';
export type { ComboboxLoader, ComboboxPage } from './useComboboxOptions';
export { Tooltip, TooltipProvider } from './Tooltip';
export type { TooltipProps, TooltipProviderProps } from './Tooltip';

export { OverlayContainerProvider, useOverlayContainer } from './OverlayContainer';

export { TimePicker } from './TimePicker';
export type { TimePickerProps } from './TimePicker';

export { DetailLayout } from './DetailLayout';
export type { DetailLayoutProps } from './DetailLayout';

export { TreeList } from './TreeList';
export type { TreeListColumn, TreeListMoveEvent, TreeListProps } from './TreeList';
export { buildTreeListModel, flattenVisibleTree, getDescendantIds } from './treeListModel';
export type { TreeListModelOptions, TreeNode, TreeNodeId } from './treeListModel';
