import { useState, useEffect, useMemo } from "react";
import { useLocation } from "wouter";
import { useAppSelector, useAppDispatch } from "@/store/hooks";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ArrowLeft, BarChart3, Megaphone, Layers, FileText, Image, ChevronDown, ChevronRight, Filter, Search, GripVertical, TrendingUp, TrendingDown, Minus } from "lucide-react";
import { DateRange } from "react-day-picker";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import DashboardMetricCards from "@/components/DashboardMetricCards";
import DashboardChartGrid from "@/components/DashboardChartGrid";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  horizontalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { 
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { metricCategories } from "@/data/metrics";
import { mockMetricsDataByDate, mockItemNames, formatMetricValue, itemHierarchy } from "@/data/mockMetricsData";
import { updateReport } from "@/store/slices/reportsSlice";
import type { TabType } from "@/store/slices/reportsSlice";
import {
  selectCurrentProjectId,
  selectCurrentProject,
  selectCurrentProjectReports,
  selectCurrentReportId,
  selectCurrentReport,
} from "@/store/selectors";

type SortDirection = 'asc' | 'desc';
type TextConditionOperator = 'contains' | 'not-contains' | 'equal';
type NumericConditionOperator = 'greater' | 'less' | 'equal' | 'between';

interface ColumnSort {
  direction: SortDirection;
}

interface TextCondition {
  type: 'text';
  operator: TextConditionOperator;
  value: string;
}

interface NumericCondition {
  type: 'numeric';
  operator: NumericConditionOperator;
  value: string;
  valueTo?: string;
}

interface StatusCondition {
  type: 'status';
  values: string[];
}

type ColumnCondition = TextCondition | NumericCondition | StatusCondition;

interface FilterMenuProps {
  columnId: string;
  columnType: 'text' | 'numeric' | 'status';
  currentSort?: ColumnSort;
  currentCondition?: ColumnCondition;
  onApplySort: (sort: ColumnSort | null) => void;
  onApplyCondition: (condition: ColumnCondition | null) => void;
  onClose?: () => void;
}

interface SortableMetricHeaderProps {
  metricId: string;
  metricName: string;
  currentSort?: ColumnSort;
  currentCondition?: ColumnCondition;
  onApplySort: (sort: ColumnSort | null) => void;
  onApplyCondition: (condition: ColumnCondition | null) => void;
}

function SortableMetricHeader({
  metricId,
  metricName,
  currentSort,
  currentCondition,
  onApplySort,
  onApplyCondition,
}: SortableMetricHeaderProps) {
  const [open, setOpen] = useState(false);
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: metricId });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  return (
    <th
      ref={setNodeRef}
      style={style}
      className="px-6 py-3 text-center text-body-sm font-medium text-muted-foreground uppercase tracking-wider relative bg-muted z-20"
      data-testid={`table-header-${metricId}`}
    >
      <div className="flex items-center justify-center gap-2">
        <button
          {...attributes}
          {...listeners}
          className="cursor-grab active:cursor-grabbing touch-none"
        >
          <GripVertical className="w-4 h-4 text-muted-foreground" />
        </button>
        <span>{metricName}</span>
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <button 
              className={`hover:text-foreground ${(currentSort || currentCondition) ? 'text-primary' : 'text-muted-foreground'}`}
              data-testid={`button-filter-${metricId}`}
            >
              <Filter className="w-3 h-3" />
            </button>
          </PopoverTrigger>
          <PopoverContent className="p-0 w-auto" align="start" sideOffset={5}>
            <FilterMenu
              columnId={metricId}
              columnType="numeric"
              currentSort={currentSort}
              currentCondition={currentCondition}
              onApplySort={onApplySort}
              onApplyCondition={onApplyCondition}
              onClose={() => setOpen(false)}
            />
          </PopoverContent>
        </Popover>
      </div>
    </th>
  );
}

// Реальные статусы Facebook Ads
const FB_AD_STATUSES = [
  { value: 'Active', label: 'Активно' },
  { value: 'Paused', label: 'На паузе' },
  { value: 'Pending Review', label: 'На проверке' },
  { value: 'Disapproved', label: 'Отклонено' },
  { value: 'Archived', label: 'В архиве' },
  { value: 'Completed', label: 'Завершено' },
];

function FilterMenu({ columnId, columnType, currentSort, currentCondition, onApplySort, onApplyCondition, onClose }: FilterMenuProps) {
  const [sortDirection, setSortDirection] = useState<SortDirection | null>(currentSort?.direction || null);
  const [conditionOperator, setConditionOperator] = useState<string | null>(
    currentCondition ? (currentCondition.type === 'status' ? 'status' : currentCondition.operator) : null
  );
  const [inputValue, setInputValue] = useState<string>(
    currentCondition && 'value' in currentCondition ? currentCondition.value : ''
  );
  const [inputValueTo, setInputValueTo] = useState<string>(
    currentCondition && currentCondition.type === 'numeric' ? currentCondition.valueTo || '' : ''
  );
  const [selectedStatuses, setSelectedStatuses] = useState<Set<string>>(
    new Set(currentCondition && currentCondition.type === 'status' ? currentCondition.values : [])
  );

  const handleApplySort = () => {
    if (sortDirection) {
      onApplySort({ direction: sortDirection });
    } else {
      onApplySort(null);
    }
  };

  const handleApplyCondition = () => {
    if (columnType === 'status') {
      if (selectedStatuses.size > 0) {
        onApplyCondition({ type: 'status', values: Array.from(selectedStatuses) });
      } else {
        onApplyCondition(null);
      }
    } else if (columnType === 'numeric' && conditionOperator) {
      const operator = conditionOperator as NumericConditionOperator;
      if (operator === 'between') {
        if (inputValue.trim() && inputValueTo.trim()) {
          onApplyCondition({ type: 'numeric', operator, value: inputValue, valueTo: inputValueTo });
        }
      } else {
        if (inputValue.trim()) {
          onApplyCondition({ type: 'numeric', operator, value: inputValue });
        }
      }
    } else if (columnType === 'text' && conditionOperator) {
      if (inputValue.trim()) {
        onApplyCondition({ type: 'text', operator: conditionOperator as TextConditionOperator, value: inputValue });
      }
    }
  };

  const handleReset = () => {
    setSortDirection(null);
    setConditionOperator(null);
    setInputValue('');
    setInputValueTo('');
    setSelectedStatuses(new Set());
    onApplySort(null);
    onApplyCondition(null);
  };

  const toggleStatus = (status: string) => {
    setSelectedStatuses(prev => {
      const newSet = new Set(prev);
      if (newSet.has(status)) {
        newSet.delete(status);
      } else {
        newSet.add(status);
      }
      return newSet;
    });
  };

  const needsInput = conditionOperator && conditionOperator !== '';
  const needsTwoInputs = conditionOperator === 'between';

  return (
    <div className="w-72 p-3 space-y-3">
      {columnType !== 'status' && (
        <div className="space-y-2 pb-2 border-b border-border">
          <div className="text-sm font-medium">Сортировка</div>
          <div className="space-y-1.5">
            <button
              onClick={() => {
                if (sortDirection === 'desc') {
                  setSortDirection(null); // Repeat click clears sort
                } else {
                  setSortDirection('desc'); // First click or switch from asc
                }
              }}
              className={`w-full px-2.5 py-1.5 text-sm text-left rounded-md transition-colors ${
                sortDirection === 'desc'
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-background hover:bg-muted border border-input'
              }`}
              data-testid={`sort-desc-${columnId}`}
              title={sortDirection === 'desc' ? 'Нажмите, чтобы сбросить сортировку' : 'Сортировать от большего к меньшему'}
            >
              {columnType === 'numeric' ? 'От большего к меньшему' : 'От Я до А'}
            </button>
            <button
              onClick={() => {
                if (sortDirection === 'asc') {
                  setSortDirection(null); // Repeat click clears sort
                } else {
                  setSortDirection('asc'); // First click or switch from desc
                }
              }}
              className={`w-full px-2.5 py-1.5 text-sm text-left rounded-md transition-colors ${
                sortDirection === 'asc'
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-background hover:bg-muted border border-input'
              }`}
              data-testid={`sort-asc-${columnId}`}
              title={sortDirection === 'asc' ? 'Нажмите, чтобы сбросить сортировку' : 'Сортировать от меньшего к большему'}
            >
              {columnType === 'numeric' ? 'От меньшего к большему' : 'От А до Я'}
            </button>
          </div>
        </div>
      )}
      
      <div className="space-y-2">
        <div className="text-sm font-medium">Условия</div>
        {columnType === 'status' ? (
          <div className="space-y-1.5">
            {FB_AD_STATUSES.map((status) => (
              <div key={status.value} className="flex items-center space-x-2">
                <Checkbox
                  id={`status-${status.value}`}
                  checked={selectedStatuses.has(status.value)}
                  onCheckedChange={() => toggleStatus(status.value)}
                />
                <Label htmlFor={`status-${status.value}`} className="cursor-pointer">
                  {status.label}
                </Label>
              </div>
            ))}
          </div>
        ) : (
          <>
            <Select
              value={conditionOperator || ''}
              onValueChange={(value) => setConditionOperator(value)}
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Выберите условие" />
              </SelectTrigger>
              <SelectContent position="popper" className="z-[200]">
                {columnType === 'numeric' ? (
                  <>
                    <SelectItem value="greater">Больше</SelectItem>
                    <SelectItem value="less">Меньше</SelectItem>
                    <SelectItem value="equal">Равно</SelectItem>
                    <SelectItem value="between">Между</SelectItem>
                  </>
                ) : (
                  <>
                    <SelectItem value="contains">Содержит</SelectItem>
                    <SelectItem value="not-contains">Не содержит</SelectItem>
                    <SelectItem value="equal">Равно</SelectItem>
                  </>
                )}
              </SelectContent>
            </Select>
            {needsInput && !needsTwoInputs && (
              <Input
                placeholder={columnType === 'numeric' ? 'Введите число' : 'Введите текст'}
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                className="h-8 text-sm"
              />
            )}
            {needsTwoInputs && (
              <div className="space-y-1.5">
                <Input
                  placeholder="От"
                  value={inputValue}
                  onChange={(e) => setInputValue(e.target.value)}
                  className="h-8 text-sm"
                />
                <Input
                  placeholder="До"
                  value={inputValueTo}
                  onChange={(e) => setInputValueTo(e.target.value)}
                  className="h-8 text-sm"
                />
              </div>
            )}
          </>
        )}
      </div>

      <div className="flex gap-1.5 pt-2">
        <Button size="sm" variant="outline" onClick={handleReset} className="flex-1 h-8 text-sm">
          Сбросить
        </Button>
        <Button 
          size="sm" 
          onClick={() => {
            handleApplySort();
            handleApplyCondition();
            onClose?.();
          }} 
          className="flex-1 h-8 text-sm"
        >
          Применить
        </Button>
      </div>
    </div>
  );
}

export default function AnalyticsPage() {
  const dispatch = useAppDispatch();
  const currentProjectId = useAppSelector(selectCurrentProjectId);
  const currentProject = useAppSelector(selectCurrentProject);
  const reports = useAppSelector(selectCurrentProjectReports);
  const currentReportId = useAppSelector(selectCurrentReportId);
  const currentReport = useAppSelector(selectCurrentReport);

  const [, setLocation] = useLocation();
  const [isEditingName, setIsEditingName] = useState(false);
  const [editedName, setEditedName] = useState("");
  const [expandedRows, setExpandedRows] = useState<Set<string>>(new Set());
  const [checkedItems, setCheckedItems] = useState<Set<string>>(new Set());
  const [checkedDates, setCheckedDates] = useState<Set<string>>(new Set());
  const [attribution, setAttribution] = useState("7-day-click");
  const [periodA, setPeriodA] = useState<DateRange | undefined>(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const weekAgo = new Date();
    weekAgo.setDate(today.getDate() - 6);
    weekAgo.setHours(0, 0, 0, 0);
    return { from: weekAgo, to: today };
  });
  const [periodB, setPeriodB] = useState<DateRange | undefined>(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const weekAgo = new Date();
    weekAgo.setDate(today.getDate() - 6);
    weekAgo.setHours(0, 0, 0, 0);
    // Предыдущий период: вычитаем 7 дней
    const bStart = new Date(weekAgo);
    bStart.setDate(bStart.getDate() - 7);
    const bEnd = new Date(today);
    bEnd.setDate(bEnd.getDate() - 7);
    return { from: bStart, to: bEnd };
  });
  const [compareEnabled, setCompareEnabled] = useState(true);
  const [showColor, setShowColor] = useState(false);
  const [alignment, setAlignment] = useState("by-week");
  const [parentDisplay, setParentDisplay] = useState<"account" | "campaign" | "adset" | "ad" | "none">("account");
  const [parentFilter, setParentFilter] = useState<TextCondition | null>(null);
  const [columnSorts, setColumnSorts] = useState<Record<string, ColumnSort>>({});
  const [columnConditions, setColumnConditions] = useState<Record<string, ColumnCondition>>({});
  const [globalSearch, setGlobalSearch] = useState("");
  const [columnOrder, setColumnOrder] = useState<string[]>([]);
  const [dateFilterOpen, setDateFilterOpen] = useState(false);
  const [statusFilterOpen, setStatusFilterOpen] = useState(false);
  const { toast} = useToast();

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const applyColumnSort = (columnId: string, sort: ColumnSort | null) => {
    setColumnSorts(prev => {
      const newSorts = { ...prev };
      if (sort) {
        newSorts[columnId] = sort;
      } else {
        delete newSorts[columnId];
      }
      return newSorts;
    });
  };

  const applyColumnCondition = (columnId: string, condition: ColumnCondition | null) => {
    setColumnConditions(prev => {
      const newConditions = { ...prev };
      if (condition) {
        newConditions[columnId] = condition;
      } else {
        delete newConditions[columnId];
      }
      return newConditions;
    });
  };

  const toggleRowExpansion = (dateKey: string) => {
    setExpandedRows(prev => {
      const newSet = new Set(prev);
      if (newSet.has(dateKey)) {
        newSet.delete(dateKey);
      } else {
        newSet.add(dateKey);
      }
      return newSet;
    });
  };

  const toggleCheckbox = (itemKey: string) => {
    setCheckedItems(prev => {
      const newSet = new Set(prev);
      if (newSet.has(itemKey)) {
        newSet.delete(itemKey);
      } else {
        newSet.add(itemKey);
      }
      return newSet;
    });
  };

  const toggleDateCheckbox = (dateKey: string, dateItems: string[]) => {
    const isChecked = checkedDates.has(dateKey);
    
    setCheckedDates(prev => {
      const newSet = new Set(prev);
      if (isChecked) {
        newSet.delete(dateKey);
      } else {
        newSet.add(dateKey);
      }
      return newSet;
    });

    setCheckedItems(prev => {
      const newSet = new Set(prev);
      dateItems.forEach(itemKey => {
        if (isChecked) {
          newSet.delete(itemKey);
        } else {
          newSet.add(itemKey);
        }
      });
      return newSet;
    });
  };

  const toggleAllDates = () => {
    const allDatesChecked = checkedDates.size === filteredTableData.length;
    
    if (allDatesChecked) {
      // Снять все
      setCheckedDates(new Set());
      setCheckedItems(new Set());
    } else {
      // Отметить все видимые после фильтрации
      const allDateKeys = new Set<string>();
      const allItemKeys = new Set<string>();
      
      filteredTableData.forEach(row => {
        allDateKeys.add(row.id);
        row.items.forEach(item => {
          allItemKeys.add(item.key);
        });
      });
      
      setCheckedDates(allDateKeys);
      setCheckedItems(allItemKeys);
    }
  };

  const handleStartEditing = () => {
    if (currentReport) {
      setEditedName(currentReport.name);
      setIsEditingName(true);
    }
  };

  const handleSaveName = () => {
    if (!currentProjectId || !currentReport || !editedName.trim()) {
      setIsEditingName(false);
      return;
    }

    if (editedName.trim() !== currentReport.name) {
      dispatch(updateReport({
        projectId: currentProjectId,
        reportId: currentReport.id,
        updates: { name: editedName.trim() },
      }));

      toast({
        title: "Success",
        description: "Report name updated",
      });
    }
    setIsEditingName(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleSaveName();
    } else if (e.key === 'Escape') {
      setIsEditingName(false);
    }
  };

  const handleToggleMetric = (metricId: string) => {
    if (!currentProjectId || !currentReport) return;

    const newMetrics = currentReport.selectedMetrics.includes(metricId)
      ? currentReport.selectedMetrics.filter(id => id !== metricId)
      : [...currentReport.selectedMetrics, metricId];

    dispatch(updateReport({
      projectId: currentProjectId,
      reportId: currentReport.id,
      updates: { selectedMetrics: newMetrics },
    }));
  };

  const handleTabChange = (tab: TabType) => {
    if (!currentProjectId || !currentReport) return;

    dispatch(updateReport({
      projectId: currentProjectId,
      reportId: currentReport.id,
      updates: { activeTab: tab },
    }));
  };

  const handleBackToSelection = () => {
    setLocation('/selection');
  };

  // Функция для получения родителя элемента
  const getParentInfo = (itemId: string) => {
    const hierarchy = itemHierarchy[itemId];
    if (!hierarchy) return null;

    let parentLabel = '';
    let parentValue = '';

    if (parentDisplay === 'account' && hierarchy.account) {
      parentLabel = 'Кабинет';
      parentValue = hierarchy.account;
    } else if (parentDisplay === 'campaign' && hierarchy.campaign) {
      parentLabel = 'Кампания';
      parentValue = hierarchy.campaign;
    } else if (parentDisplay === 'adset' && hierarchy.adset) {
      parentLabel = 'Группа';
      parentValue = hierarchy.adset;
    } else if (parentDisplay === 'ad' && (hierarchy as any).ad) {
      parentLabel = 'Объявление';
      parentValue = (hierarchy as any).ad;
    }

    return parentValue ? { label: parentLabel, value: parentValue } : null;
  };

  // Получить название колонки родителя
  const getParentColumnLabel = () => {
    const labels: Record<string, string> = {
      'account': 'Кабинет',
      'campaign': 'Кампания',
      'adset': 'Группа',
      'ad': 'Объявление',
    };
    return labels[parentDisplay] || 'Родитель';
  };

  // Цветовая схема для разных родителей (для визуальной дифференциации)
  const getParentBadgeColor = (parentValue: string) => {
    const colors: Record<string, string> = {
      'Nike Russia': 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200',
      'Adidas Sport': 'bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-200',
      'Puma Active': 'bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-200',
      'Reebok Fit': 'bg-pink-100 text-pink-800 dark:bg-pink-900 dark:text-pink-200',
      'Campaign Alpha': 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200',
      'Campaign Beta': 'bg-cyan-100 text-cyan-800 dark:bg-cyan-900 dark:text-cyan-200',
      'Campaign Gamma': 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900 dark:text-indigo-200',
      'Campaign Delta': 'bg-rose-100 text-rose-800 dark:bg-rose-900 dark:text-rose-200',
      'Campaign Epsilon': 'bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-200',
    };
    return colors[parentValue] || 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200';
  };

  if (!currentProjectId || !currentProject) {
    return (
      <div className="flex flex-col h-full bg-background">
        <div className="border-b border-border px-6 py-4">
          <h1 className="text-display-lg text-foreground">Analytics</h1>
        </div>
        <div className="flex-1 flex items-center justify-center">
          <div className="text-center">
            <p className="text-body text-muted-foreground mb-4">
              No project selected. Please select a project first.
            </p>
            <Button onClick={() => setLocation('/projects')} data-testid="button-back-to-projects">
              <ArrowLeft className="w-4 h-4 mr-2" />
              Back to Projects
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (!currentReport) {
    return (
      <div className="flex flex-col h-full bg-background">
        <div className="border-b border-border">
          <div className="px-6 py-4 flex items-center gap-4">
            <Button 
              variant="ghost" 
              size="icon"
              onClick={handleBackToSelection}
              data-testid="button-back"
              className="flex-shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
            </Button>
            <h1 className="text-display-lg text-foreground">Analytics</h1>
          </div>
        </div>
        <div className="flex-1 flex items-center justify-center">
          <div className="text-center">
            <BarChart3 className="w-16 h-16 text-muted-foreground mx-auto mb-4" />
            <p className="text-body text-muted-foreground mb-4">
              No report available. Please create a report first.
            </p>
            <Button onClick={() => setLocation('/selection')} data-testid="button-create-report">
              Go to Selection
            </Button>
          </div>
        </div>
      </div>
    );
  }

  // Функция фильтрации дат по периоду
  const filterDatesByPeriod = (period: DateRange | undefined, dates: string[]) => {
    if (!period?.from) return dates;
    const fromTime = period.from.getTime();
    const toTime = period.to?.getTime() || period.from.getTime();
    return dates.filter(dateStr => {
      // Parse DD.MM.YYYY format (Russian locale from mockMetricsData)
      const [day, month, year] = dateStr.split('.').map(Number);
      const date = new Date(year, month - 1, day);
      const dateTime = date.getTime();
      return dateTime >= fromTime && dateTime <= toTime;
    });
  };

  // Получить данные для отображения: строки группируются по датам
  const getTableData = () => {
    if (!currentReport) return [];
    
    const activeTab = currentReport.activeTab;
    const selectedIds = currentReport.selections?.[activeTab] ?? [];
    
    if (selectedIds.length === 0) return [];
    
    // Собираем все уникальные даты и фильтруем по periodA
    const allDates = Object.keys(mockMetricsDataByDate);
    const filteredDates = filterDatesByPeriod(periodA, allDates);
    
    // Для каждой даты агрегируем метрики выбранных элементов
    return filteredDates.map(date => {
      const dateData = mockMetricsDataByDate[date];
      
      // Собираем детализацию по каждому элементу
      const items = selectedIds.map(itemId => {
        const itemMetrics = dateData[itemId] || {};
        const itemKey = `${date}-${itemId}`;
        
        return {
          id: itemId,
          key: itemKey,
          name: mockItemNames[activeTab]?.[itemId]?.name || itemId,
          subtitle: mockItemNames[activeTab]?.[itemId]?.subtitle || '',
          status: mockItemNames[activeTab]?.[itemId]?.status || 'Unknown',
          thumbnail: mockItemNames[activeTab]?.[itemId]?.thumbnail || '',
          metrics: itemMetrics,
        };
      });
      
      // Агрегируем метрики ТОЛЬКО выбранных чекбоксами элементов
      const aggregatedMetrics: Record<string, number> = {};
      items.forEach(item => {
        // Если чекбокс отмечен, добавляем метрики к агрегации
        if (checkedItems.has(item.key)) {
          Object.entries(item.metrics).forEach(([metricKey, value]) => {
            if (!aggregatedMetrics[metricKey]) {
              aggregatedMetrics[metricKey] = 0;
            }
            aggregatedMetrics[metricKey] += value;
          });
        }
      });
      
      return {
        id: date,
        date,
        metrics: aggregatedMetrics,
        items, // детализация по элементам
      };
    });
  };

  const tableData = getTableData();
  const activeTab = currentReport?.activeTab || 'campaigns';
  const selectedMetrics = currentReport?.selectedMetrics || [];

  // Initialize column order when selectedMetrics change
  useEffect(() => {
    setColumnOrder(selectedMetrics);
  }, [selectedMetrics.join(',')]);

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;

    if (over && active.id !== over.id) {
      setColumnOrder((items) => {
        const oldIndex = items.indexOf(active.id as string);
        const newIndex = items.indexOf(over.id as string);
        return arrayMove(items, oldIndex, newIndex);
      });
    }
  };

  // Use columnOrder for rendering, fallback to selectedMetrics if order not initialized
  const orderedMetrics = columnOrder.length > 0 ? columnOrder : selectedMetrics;

  // Применяем фильтры к данным таблицы
  const filteredTableData = useMemo(() => {
    let result = [...tableData];

    // Применяем сортировку даты если есть
    const dateSort = columnSorts['date'];
    if (dateSort) {
      result = [...result].sort((a, b) => {
        const aVal = a.date.toLowerCase();
        const bVal = b.date.toLowerCase();
        return dateSort.direction === 'asc' 
          ? aVal.localeCompare(bVal) 
          : bVal.localeCompare(aVal);
      });
    }

    // Применяем условие для даты если есть
    const dateCondition = columnConditions['date'];
    if (dateCondition && dateCondition.type === 'text') {
      result = result.filter(dateRow => {
        const date = dateRow.date.toLowerCase();
        const value = dateCondition.value.toLowerCase();
        
        switch (dateCondition.operator) {
          case 'contains':
            return date.includes(value);
          case 'not-contains':
            return !date.includes(value);
          case 'equal':
            return date === value;
          default:
            return true;
        }
      });
    }

    return result.map(dateRow => {
      let filteredItems = [...dateRow.items];

      // Применяем условия для статуса
      const statusCondition = columnConditions['status'];
      if (statusCondition && statusCondition.type === 'status') {
        filteredItems = filteredItems.filter(item => 
          statusCondition.values.includes(item.status)
        );
      }

      // Применяем фильтр родителя если есть
      if (parentFilter && parentDisplay !== 'none') {
        filteredItems = filteredItems.filter(item => {
          const parentInfo = getParentInfo(item.id);
          if (!parentInfo) return false;
          const parentValue = parentInfo.value.toLowerCase();
          const filterValue = parentFilter.value.toLowerCase();
          
          switch (parentFilter.operator) {
            case 'contains':
              return parentValue.includes(filterValue);
            case 'not-contains':
              return !parentValue.includes(filterValue);
            case 'equal':
              return parentValue === filterValue;
            default:
              return true;
          }
        });
      }

      // Применяем сортировки для метрик
      Object.entries(columnSorts).forEach(([columnId, sort]) => {
        if (columnId === 'date' || columnId === 'status') return;
        filteredItems = [...filteredItems].sort((a, b) => {
          const aVal = a.metrics[columnId] || 0;
          const bVal = b.metrics[columnId] || 0;
          return sort.direction === 'desc' ? bVal - aVal : aVal - bVal;
        });
      });

      // Применяем условия для метрик и текстовых полей
      Object.entries(columnConditions).forEach(([columnId, condition]) => {
        if (columnId === 'date' || columnId === 'status') return;
        
        if (condition.type === 'numeric') {
          const compareValue = parseFloat(condition.value || '0');
          const compareValueTo = condition.valueTo ? parseFloat(condition.valueTo) : 0;
          
          filteredItems = filteredItems.filter(item => {
            const value = parseFloat(String(item.metrics[columnId] || 0));
            
            switch (condition.operator) {
              case 'greater':
                return value > compareValue;
              case 'less':
                return value < compareValue;
              case 'equal':
                return value === compareValue;
              case 'between':
                return value >= compareValue && value <= compareValueTo;
              default:
                return true;
            }
          });
        } else if (condition.type === 'text') {
          filteredItems = filteredItems.filter(item => {
            const itemValue = String((item as any)[columnId] || '').toLowerCase();
            const filterValue = condition.value.toLowerCase();
            
            switch (condition.operator) {
              case 'contains':
                return itemValue.includes(filterValue);
              case 'not-contains':
                return !itemValue.includes(filterValue);
              case 'equal':
                return itemValue === filterValue;
              default:
                return true;
            }
          });
        }
      });

      // Применяем глобальный поиск
      if (globalSearch.trim()) {
        const searchLower = globalSearch.toLowerCase();
        filteredItems = filteredItems.filter(item => {
          const nameMatch = item.name.toLowerCase().includes(searchLower);
          const subtitleMatch = item.subtitle.toLowerCase().includes(searchLower);
          const idMatch = item.id.toLowerCase().includes(searchLower);
          const statusMatch = item.status.toLowerCase().includes(searchLower);
          
          let parentMatch = false;
          if (parentDisplay !== 'none') {
            const parentInfo = getParentInfo(item.id);
            if (parentInfo) {
              parentMatch = parentInfo.value.toLowerCase().includes(searchLower);
            }
          }
          
          return nameMatch || subtitleMatch || idMatch || statusMatch || parentMatch;
        });
      }

      // Пересчитываем агрегированные метрики для отфильтрованных items
      const aggregatedMetrics: Record<string, number> = {};
      filteredItems.forEach(item => {
        if (checkedItems.has(item.key)) {
          Object.entries(item.metrics).forEach(([metricKey, value]) => {
            if (!aggregatedMetrics[metricKey]) {
              aggregatedMetrics[metricKey] = 0;
            }
            aggregatedMetrics[metricKey] += value;
          });
        }
      });

      return {
        ...dateRow,
        items: filteredItems,
        metrics: aggregatedMetrics,
      };
    }).filter(dateRow => dateRow.items.length > 0);
  }, [tableData, columnSorts, columnConditions, checkedItems, parentDisplay, parentFilter, globalSearch]);

  // Вычисляем статус для даты - "Активно" если хоть один дочерний элемент активен
  const getDateStatus = (items: any[]) => {
    return items.some(item => item.status === 'Active') ? 'Active' : 'Paused';
  };

  // Вычисляем изменение метрики для item между двумя периодами
  const calculateItemMetricChange = (itemId: string, metricId: string) => {
    if (!periodA || !compareEnabled || !periodB) {
      return null;
    }

    const allDates = Object.keys(mockMetricsDataByDate);
    const currentDates = filterDatesByPeriod(periodA, allDates);
    const previousDates = filterDatesByPeriod(periodB, allDates);

    const calculateTotal = (dates: string[]) => {
      let total = 0;
      dates.forEach(date => {
        const dateData = mockMetricsDataByDate[date];
        if (dateData[itemId]?.[metricId] !== undefined) {
          total += dateData[itemId][metricId];
        }
      });
      return total;
    };

    const current = calculateTotal(currentDates);
    const previous = calculateTotal(previousDates);
    
    const percentChange = previous === 0 
      ? (current > 0 ? 100 : 0)
      : ((current - previous) / previous) * 100;

    return { current, previous, percentChange };
  };

  // Вычисляем изменение метрики для строки даты (агрегированные данные) между двумя периодами
  const calculateDateMetricChange = (date: string, metricId: string, items: any[]) => {
    if (!periodA || !compareEnabled || !periodB) {
      return null;
    }

    const allDates = Object.keys(mockMetricsDataByDate);
    const currentDates = filterDatesByPeriod(periodA, allDates);
    const previousDates = filterDatesByPeriod(periodB, allDates);

    // Находим индекс текущей даты в периоде A
    const dateIndexA = currentDates.indexOf(date);
    if (dateIndexA === -1) return null;

    // Берём соответствующую дату из периода B
    const correspondingDateB = previousDates[dateIndexA];
    if (!correspondingDateB) return null;

    // Считаем текущее значение (агрегация по всем items для этой даты)
    const dateDataCurrent = mockMetricsDataByDate[date];
    let current = 0;
    items.forEach(item => {
      if (dateDataCurrent[item.id]?.[metricId] !== undefined) {
        current += dateDataCurrent[item.id][metricId];
      }
    });

    // Считаем предыдущее значение (агрегация по всем items для соответствующей даты из периода B)
    const dateDataPrevious = mockMetricsDataByDate[correspondingDateB];
    let previous = 0;
    items.forEach(item => {
      if (dateDataPrevious?.[item.id]?.[metricId] !== undefined) {
        previous += dateDataPrevious[item.id][metricId];
      }
    });

    const percentChange = previous === 0 
      ? (current > 0 ? 100 : 0)
      : ((current - previous) / previous) * 100;

    return { current, previous, percentChange };
  };

  // Вычисляем строку "Сумма" - агрегация только отмеченных дат
  const getSummaryRow = () => {
    const summaryMetrics: Record<string, number> = {};
    
    filteredTableData.forEach(row => {
      // Включаем в сумму только если дата отмечена чекбоксом
      if (checkedDates.has(row.id)) {
        Object.entries(row.metrics).forEach(([metricKey, value]) => {
          if (!summaryMetrics[metricKey]) {
            summaryMetrics[metricKey] = 0;
          }
          summaryMetrics[metricKey] += value;
        });
      }
    });
    
    return summaryMetrics;
  };

  const summaryRow = getSummaryRow();

  // Автоматически отмечаем все элементы и даты при загрузке/изменении данных
  useEffect(() => {
    if (!currentReport) return;
    
    const allItemKeys = new Set<string>();
    const allDateKeys = new Set<string>();
    
    tableData.forEach(row => {
      allDateKeys.add(row.id);
      row.items.forEach(item => {
        allItemKeys.add(item.key);
      });
    });
    
    // Обновляем только если список изменился
    if (allItemKeys.size > 0) {
      setCheckedItems(allItemKeys);
      setCheckedDates(allDateKeys);
    }
  }, [currentReport?.id, currentReport?.activeTab, currentReport?.selections]);

  return (
    <div className="flex flex-col h-full bg-background">
        <div className="border-b border-border">
          <div className="px-6 py-4">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-start gap-4">
                <Button 
                  variant="ghost" 
                  size="icon"
                  onClick={handleBackToSelection}
                  data-testid="button-back"
                  className="flex-shrink-0 mt-1"
                >
                  <ArrowLeft className="w-4 h-4" />
                </Button>
                <div className="flex flex-col gap-1">
                  {isEditingName ? (
                    <input
                      type="text"
                      value={editedName}
                      onChange={(e) => setEditedName(e.target.value)}
                      onBlur={handleSaveName}
                      onKeyDown={handleKeyDown}
                      autoFocus
                      className="text-display-lg text-foreground font-bold bg-transparent border-b border-foreground outline-none w-full"
                      data-testid="input-report-name-edit"
                    />
                  ) : (
                    <h1
                      onClick={handleStartEditing}
                      className="text-display-lg text-foreground cursor-pointer hover:opacity-80 font-bold"
                      data-testid="text-report-name"
                    >
                      {currentReport.name}
                    </h1>
                  )}
                  <p className="text-body-sm text-muted-foreground" data-testid="text-created-date">
                    Created: {new Date(currentReport.createdAt).toLocaleString('ru-RU', {
                      day: '2-digit',
                      month: '2-digit',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit'
                    })}
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-center gap-4 flex-1">
                <div className="flex items-center gap-2">
                  <Select value={parentDisplay} onValueChange={(value: any) => setParentDisplay(value)}>
                    <SelectTrigger className="w-[190px] h-12" data-testid="select-parent-display">
                      <div className="flex items-center justify-between w-full">
                        <span className="text-base">{
                          parentDisplay === 'account' ? 'Кабинет' : 
                          parentDisplay === 'campaign' ? 'Кампания' : 
                          parentDisplay === 'adset' ? 'Группа' : 
                          parentDisplay === 'ad' ? 'Объявление' : 
                          'Не показывать'
                        }</span>
                        <span className="text-body-sm text-muted-foreground ml-4">Родитель:</span>
                      </div>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="account">Кабинет</SelectItem>
                      {(activeTab === 'adsets' || activeTab === 'ads' || activeTab === 'creatives') && (
                        <SelectItem value="campaign">Кампания</SelectItem>
                      )}
                      {(activeTab === 'ads' || activeTab === 'creatives') && (
                        <SelectItem value="adset">Группа</SelectItem>
                      )}
                      {activeTab === 'creatives' && (
                        <SelectItem value="ad">Объявление</SelectItem>
                      )}
                      <SelectItem value="none">Не показывать</SelectItem>
                    </SelectContent>
                  </Select>
                  {parentDisplay !== 'none' && (
                    <Popover>
                      <PopoverTrigger asChild>
                        <button 
                          className={`px-2 py-2 rounded-md border border-input hover:bg-muted transition-colors ${parentFilter ? 'bg-primary/10 border-primary' : ''}`}
                          data-testid="button-filter-parent"
                        >
                          <Filter className={`w-4 h-4 ${parentFilter ? 'text-primary' : 'text-muted-foreground'}`} />
                        </button>
                      </PopoverTrigger>
                      <PopoverContent className="p-4 w-80" align="start">
                        <div className="space-y-3">
                          <div className="text-sm font-medium">Фильтр родителя</div>
                          <Select
                            value={parentFilter?.operator || ''}
                            onValueChange={(value) => {
                              if (parentFilter) {
                                setParentFilter({ ...parentFilter, operator: value as TextConditionOperator });
                              } else {
                                setParentFilter({ type: 'text', operator: value as TextConditionOperator, value: '' });
                              }
                            }}
                          >
                            <SelectTrigger>
                              <SelectValue placeholder="Выберите условие" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="contains">Содержит</SelectItem>
                              <SelectItem value="not-contains">Не содержит</SelectItem>
                              <SelectItem value="equal">Равно</SelectItem>
                            </SelectContent>
                          </Select>
                          {parentFilter && (
                            <Input
                              placeholder="Введите значение"
                              value={parentFilter.value}
                              onChange={(e) => setParentFilter({ ...parentFilter, value: e.target.value })}
                            />
                          )}
                          <div className="flex gap-2 pt-2">
                            <Button 
                              size="sm" 
                              variant="outline" 
                              onClick={() => setParentFilter(null)} 
                              className="flex-1"
                            >
                              Сбросить
                            </Button>
                          </div>
                        </div>
                      </PopoverContent>
                    </Popover>
                  )}
                </div>
                <Select value={attribution} onValueChange={setAttribution}>
                  <SelectTrigger className="w-[240px] h-12" data-testid="select-attribution">
                    <div className="flex items-center justify-between w-full">
                      <span className="text-base">{attribution === '7-day-click' ? '7-дн клик' : attribution === '1-day-click' ? '1-дн клик' : '28-дн клик'}</span>
                      <span className="text-body-sm text-muted-foreground ml-4">Аттрибуция:</span>
                    </div>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="7-day-click">7-дн клик</SelectItem>
                    <SelectItem value="1-day-click">1-дн клик</SelectItem>
                    <SelectItem value="28-day-click">28-дн клик</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-col gap-2">
                <DateRangePicker
                  periodA={periodA}
                  periodB={periodB}
                  compareEnabled={compareEnabled}
                  showColor={showColor}
                  alignment={alignment}
                  onChange={(data) => {
                    setPeriodA(data.periodA);
                    setPeriodB(data.periodB);
                    setCompareEnabled(data.compareEnabled);
                    setShowColor(data.showColor);
                    setAlignment(data.alignment);
                  }}
                  className="w-auto min-w-[280px]"
                />
              </div>
            </div>
          </div>
        </div>
        
        <div className="flex-1 overflow-y-auto">
          <div className="w-full">
            <div className="p-6">
              <DashboardChartGrid report={currentReport} projectId={currentProjectId} periodA={periodA} periodB={compareEnabled ? periodB : undefined} />
              <DashboardMetricCards report={currentReport} periodA={periodA} periodB={compareEnabled ? periodB : undefined} />
            </div>

            <div className="flex border-b border-border w-full">
              <button
                onClick={() => handleTabChange('campaigns')}
                className={`flex items-center gap-3 px-6 py-4 border-b-2 transition-colors ${
                  activeTab === 'campaigns'
                    ? 'border-primary text-primary'
                    : 'border-transparent text-muted-foreground hover:text-foreground'
                }`}
                data-testid="tab-campaigns"
              >
                <Megaphone className="w-5 h-5" />
                <span className="font-medium">Кампании</span>
              </button>
              <button
                onClick={() => handleTabChange('adsets')}
                className={`flex items-center gap-3 px-6 py-4 border-b-2 transition-colors ${
                  activeTab === 'adsets'
                    ? 'border-primary text-primary'
                    : 'border-transparent text-muted-foreground hover:text-foreground'
                }`}
                data-testid="tab-adsets"
              >
                <Layers className="w-5 h-5" />
                <span className="font-medium">Группы объявлений</span>
              </button>
              <button
                onClick={() => handleTabChange('ads')}
                className={`flex items-center gap-3 px-6 py-4 border-b-2 transition-colors ${
                  activeTab === 'ads'
                    ? 'border-primary text-primary'
                    : 'border-transparent text-muted-foreground hover:text-foreground'
                }`}
                data-testid="tab-ads"
              >
                <FileText className="w-5 h-5" />
                <span className="font-medium">Объявления</span>
              </button>
              <button
                onClick={() => handleTabChange('creatives')}
                className={`flex items-center gap-3 px-6 py-4 border-b-2 transition-colors ${
                  activeTab === 'creatives'
                    ? 'border-primary text-primary'
                    : 'border-transparent text-muted-foreground hover:text-foreground'
                }`}
                data-testid="tab-creatives"
              >
                <Image className="w-5 h-5" />
                <span className="font-medium">Креативы</span>
              </button>
            </div>
            
            <div>
              {filteredTableData.length > 0 ? (
                <div className="overflow-hidden">
                  <div className="overflow-x-auto">
                    <DndContext
                      sensors={sensors}
                      collisionDetection={closestCenter}
                      onDragEnd={handleDragEnd}
                    >
                      <table className="w-full" data-testid="table-metrics">
                        <thead className="bg-muted sticky top-0 z-20">
                          <tr>
                            <th className="px-4 py-3 text-left sticky left-0 bg-muted z-30 w-12" data-testid="table-header-checkbox">
                              <Checkbox
                                checked={checkedDates.size === filteredTableData.length && filteredTableData.length > 0}
                                onCheckedChange={toggleAllDates}
                                data-testid="checkbox-all-dates"
                              />
                            </th>
                            <th className="px-6 py-3 text-left text-body-sm font-medium text-muted-foreground uppercase tracking-wider bg-muted z-20" data-testid="table-header-date">
                              <div className="flex items-center gap-2">
                                <span>Дата</span>
                                <Popover open={dateFilterOpen} onOpenChange={setDateFilterOpen} modal={false}>
                                  <PopoverTrigger asChild>
                                    <button 
                                      className={`hover:text-foreground ${(columnSorts['date'] || columnConditions['date']) ? 'text-primary' : 'text-muted-foreground'}`}
                                      data-testid="button-filter-date"
                                    >
                                      <Filter className="w-3 h-3" />
                                    </button>
                                  </PopoverTrigger>
                                  <PopoverContent className="p-0 w-auto z-50" align="start" sideOffset={5}>
                                    <FilterMenu
                                      columnId="date"
                                      columnType="text"
                                      currentSort={columnSorts['date']}
                                      currentCondition={columnConditions['date']}
                                      onApplySort={(sort) => applyColumnSort('date', sort)}
                                      onApplyCondition={(condition) => applyColumnCondition('date', condition)}
                                      onClose={() => setDateFilterOpen(false)}
                                    />
                                  </PopoverContent>
                                </Popover>
                              </div>
                            </th>
                            <th className="px-6 py-3 text-left text-body-sm font-medium text-muted-foreground uppercase tracking-wider bg-muted z-20" data-testid="table-header-status">
                              <div className="flex items-center gap-2">
                                <span>Статус</span>
                                <Popover open={statusFilterOpen} onOpenChange={setStatusFilterOpen}>
                                  <PopoverTrigger asChild>
                                    <button 
                                      className={`hover:text-foreground ${columnConditions['status'] ? 'text-primary' : 'text-muted-foreground'}`}
                                      data-testid="button-filter-status"
                                    >
                                      <Filter className="w-3 h-3" />
                                    </button>
                                  </PopoverTrigger>
                                  <PopoverContent className="p-0 w-auto" align="start" sideOffset={5}>
                                    <FilterMenu
                                      columnId="status"
                                      columnType="status"
                                      currentSort={columnSorts['status']}
                                      currentCondition={columnConditions['status']}
                                      onApplySort={(sort) => applyColumnSort('status', sort)}
                                      onApplyCondition={(condition) => applyColumnCondition('status', condition)}
                                      onClose={() => setStatusFilterOpen(false)}
                                    />
                                  </PopoverContent>
                                </Popover>
                              </div>
                            </th>
                            <SortableContext
                              items={orderedMetrics}
                              strategy={horizontalListSortingStrategy}
                            >
                              {orderedMetrics.map((metricId) => {
                                const allMetrics = metricCategories.flatMap(cat => {
                                  if (cat.subcategories) {
                                    return cat.subcategories.flatMap(sub => sub.metrics);
                                  }
                                  return cat.metrics || [];
                                });
                                const metric = allMetrics.find(m => m.id === metricId);
                                return (
                                  <SortableMetricHeader
                                    key={metricId}
                                    metricId={metricId}
                                    metricName={metric?.name || metricId}
                                    currentSort={columnSorts[metricId]}
                                    currentCondition={columnConditions[metricId]}
                                    onApplySort={(sort) => applyColumnSort(metricId, sort)}
                                    onApplyCondition={(condition) => applyColumnCondition(metricId, condition)}
                                  />
                                );
                              })}
                            </SortableContext>
                          </tr>
                        </thead>
                      <tbody className="bg-background divide-y divide-border">
                        {filteredTableData.map((row) => {
                          const isExpanded = expandedRows.has(row.id);
                          const dateStatus = getDateStatus(row.items);
                          const dateItemKeys = row.items.map(item => item.key);
                          
                          const mainRow = (
                            <tr key={row.id} data-testid={`table-row-${row.id}`} className="hover:bg-muted/50">
                              <td className="px-4 py-4 sticky left-0 bg-background hover:bg-muted/50 z-10">
                                <Checkbox
                                  checked={checkedDates.has(row.id)}
                                  onCheckedChange={() => toggleDateCheckbox(row.id, dateItemKeys)}
                                  data-testid={`checkbox-date-${row.id}`}
                                />
                              </td>
                              <td className="px-6 py-4 whitespace-nowrap bg-background hover:bg-muted/50" data-testid={`table-cell-date-${row.id}`}>
                                <button
                                  onClick={() => toggleRowExpansion(row.id)}
                                  className="flex items-center gap-2 w-full text-left"
                                >
                                  {isExpanded ? (
                                    <ChevronDown className="w-4 h-4 text-muted-foreground" />
                                  ) : (
                                    <ChevronRight className="w-4 h-4 text-muted-foreground" />
                                  )}
                                  <span className="text-body font-medium text-foreground">{row.date}</span>
                                </button>
                              </td>
                              <td className="px-6 py-4 whitespace-nowrap text-body text-foreground">
                                <span className={`inline-flex items-center px-2 py-1 rounded-full text-body-sm font-medium ${
                                  dateStatus === 'Active' 
                                    ? 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200' 
                                    : 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200'
                                }`}>
                                  {dateStatus === 'Active' ? 'Активно' : 'На паузе'}
                                </span>
                              </td>
                              {orderedMetrics.map((metricId) => {
                                const change = calculateDateMetricChange(row.date, metricId, row.items);
                                const isCostMetric = metricId.includes('cost') || metricId.includes('cpc') || metricId === 'spend';
                                
                                return (
                                  <td
                                    key={metricId}
                                    className="px-6 py-4 whitespace-nowrap text-body text-foreground text-center"
                                    data-testid={`table-cell-${row.id}-${metricId}`}
                                  >
                                    <div className="flex flex-col items-center gap-1">
                                      <div>
                                        {row.metrics[metricId] !== undefined
                                          ? formatMetricValue(row.metrics[metricId], metricId)
                                          : '-'}
                                      </div>
                                      {change && (
                                        <div className="flex items-center gap-1">
                                          {change.percentChange === 0 ? (
                                            <Minus className="w-3 h-3 text-muted-foreground" />
                                          ) : change.percentChange > 0 ? (
                                            <TrendingUp className={`w-3 h-3 ${
                                              isCostMetric 
                                                ? 'text-red-600 dark:text-red-500' 
                                                : 'text-green-600 dark:text-green-500'
                                            }`} />
                                          ) : (
                                            <TrendingDown className={`w-3 h-3 ${
                                              isCostMetric 
                                                ? 'text-green-600 dark:text-green-500' 
                                                : 'text-red-600 dark:text-red-500'
                                            }`} />
                                          )}
                                          <span className={`text-xs font-medium ${
                                            change.percentChange === 0 
                                              ? 'text-muted-foreground'
                                              : isCostMetric 
                                                ? (change.percentChange < 0 ? 'text-green-600 dark:text-green-500' : 'text-red-600 dark:text-red-500')
                                                : (change.percentChange > 0 ? 'text-green-600 dark:text-green-500' : 'text-red-600 dark:text-red-500')
                                          }`}>
                                            {Math.abs(change.percentChange).toFixed(1)}%
                                          </span>
                                        </div>
                                      )}
                                    </div>
                                  </td>
                                );
                              })}
                            </tr>
                          );
                          
                          // Header для дочерних строк (появляется при раскрытии даты)
                          const childHeader = null;
                          
                          // Дочерние строки (элементы внутри даты)
                          const subRows = isExpanded ? row.items.map((item, itemIndex) => {
                            const parentInfo = getParentInfo(item.id);
                            const isLastItem = itemIndex === row.items.length - 1;
                            
                            return (
                              <tr key={item.key} className="hover:bg-muted/50 relative" data-testid={`table-subrow-${row.id}-${item.id}`}>
                                <td className="px-4 py-3 sticky left-0 bg-background hover:bg-muted/50 z-10">
                                  <Checkbox
                                    checked={checkedItems.has(item.key)}
                                    onCheckedChange={() => toggleCheckbox(item.key)}
                                    data-testid={`checkbox-${item.key}`}
                                  />
                                </td>
                                <td className="px-6 py-3 whitespace-nowrap bg-background hover:bg-muted/50 relative">
                                  <div className="pl-8 flex items-center gap-3 relative">
                                    {/* Вертикальная линия и горизонтальная ветка */}
                                    <div className="absolute left-0 top-0 bottom-0 w-8 flex items-center">
                                      {/* Вертикальная линия */}
                                      {!isLastItem && (
                                        <div className="absolute left-4 top-0 bottom-0 w-px bg-border"></div>
                                      )}
                                      {/* Вертикальная линия для последнего элемента (только до середины) */}
                                      {isLastItem && (
                                        <div className="absolute left-4 top-0 h-1/2 w-px bg-border"></div>
                                      )}
                                      {/* Горизонтальная ветка */}
                                      <div className="absolute left-4 top-1/2 w-4 h-px bg-border"></div>
                                    </div>
                                    {activeTab === 'creatives' && (
                                      item.thumbnail ? (
                                        <img 
                                          src={item.thumbnail} 
                                          alt={item.name}
                                          className="w-12 h-12 object-cover rounded border border-border flex-shrink-0"
                                          data-testid={`thumbnail-${item.key}`}
                                        />
                                      ) : (
                                        <div className="w-12 h-12 bg-muted rounded border border-border flex items-center justify-center flex-shrink-0">
                                          <Image className="w-5 h-5 text-muted-foreground" />
                                        </div>
                                      )
                                    )}
                                    <div>
                                      {parentDisplay !== 'none' && parentInfo && (
                                        <div className="mb-1">
                                          <span className={`inline-flex items-center px-2 py-0.5 rounded text-body-sm font-medium ${getParentBadgeColor(parentInfo.value)}`}>
                                            {parentInfo.value}
                                          </span>
                                        </div>
                                      )}
                                      <div className="text-body text-foreground">{item.name}</div>
                                      <div className="text-body-sm text-muted-foreground">ID: {item.subtitle}</div>
                                    </div>
                                  </div>
                                </td>
                                <td className="px-6 py-3 whitespace-nowrap text-body text-foreground">
                                  <span className={`inline-flex items-center px-2 py-1 rounded-full text-body-sm font-medium ${
                                    item.status === 'Active' 
                                      ? 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200' 
                                      : 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200'
                                  }`}>
                                    {item.status}
                                  </span>
                                </td>
                                {orderedMetrics.map((metricId) => {
                                  const change = calculateItemMetricChange(item.id, metricId);
                                  const isCostMetric = metricId.includes('cost') || metricId.includes('cpc') || metricId === 'spend';
                                  
                                  return (
                                    <td
                                      key={metricId}
                                      className="px-6 py-3 whitespace-nowrap text-body text-foreground text-center"
                                      data-testid={`table-subcell-${row.id}-${item.id}-${metricId}`}
                                    >
                                      <div className="flex flex-col items-center gap-1">
                                        <div>
                                          {item.metrics[metricId] !== undefined
                                            ? formatMetricValue(item.metrics[metricId], metricId)
                                            : '-'}
                                        </div>
                                        {change && (
                                          <div className="flex items-center gap-1">
                                            {change.percentChange === 0 ? (
                                              <Minus className="w-3 h-3 text-muted-foreground" />
                                            ) : change.percentChange > 0 ? (
                                              <TrendingUp className={`w-3 h-3 ${
                                                isCostMetric 
                                                  ? 'text-red-600 dark:text-red-500' 
                                                  : 'text-green-600 dark:text-green-500'
                                              }`} />
                                            ) : (
                                              <TrendingDown className={`w-3 h-3 ${
                                                isCostMetric 
                                                  ? 'text-green-600 dark:text-green-500' 
                                                  : 'text-red-600 dark:text-red-500'
                                              }`} />
                                            )}
                                            <span className={`text-xs font-medium ${
                                              change.percentChange === 0 
                                                ? 'text-muted-foreground'
                                                : isCostMetric 
                                                  ? (change.percentChange < 0 ? 'text-green-600 dark:text-green-500' : 'text-red-600 dark:text-red-500')
                                                  : (change.percentChange > 0 ? 'text-green-600 dark:text-green-500' : 'text-red-600 dark:text-red-500')
                                            }`}>
                                              {Math.abs(change.percentChange).toFixed(1)}%
                                            </span>
                                          </div>
                                        )}
                                      </div>
                                    </td>
                                  );
                                })}
                              </tr>
                            );
                          }) : [];
                          
                          return childHeader ? [mainRow, childHeader, ...subRows] : [mainRow, ...subRows];
                        })}
                        {checkedDates.size > 0 && (
                          <tr className="bg-primary/5 border-t-2 border-primary font-bold" data-testid="table-row-summary">
                            <td className="px-4 py-4 sticky left-0 bg-primary/5 z-10">
                            </td>
                            <td className="px-6 py-4 whitespace-nowrap bg-primary/5" data-testid="table-cell-summary-label">
                              <span className="text-body font-bold text-foreground">Сумма</span>
                            </td>
                            <td className="px-6 py-4 whitespace-nowrap text-body text-foreground"></td>
                            {orderedMetrics.map((metricId) => (
                              <td
                                key={metricId}
                                className="px-6 py-4 whitespace-nowrap text-body font-bold text-foreground text-center"
                                data-testid={`table-cell-summary-${metricId}`}
                              >
                                {summaryRow[metricId] !== undefined
                                  ? formatMetricValue(summaryRow[metricId], metricId)
                                  : '-'}
                              </td>
                            ))}
                          </tr>
                        )}
                      </tbody>
                    </table>
                    </DndContext>
                  </div>
                </div>
              ) : (
                <div className="text-center py-12" data-testid="empty-state">
                  <BarChart3 className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
                  {tableData.length > 0 ? (
                    <div className="space-y-3">
                      <div>
                        <p className="text-muted-foreground mb-2 font-medium">Нет данных, соответствующих примененным фильтрам</p>
                        <p className="text-sm text-muted-foreground">Попробуйте изменить условия фильтрации или сбросить фильтры</p>
                      </div>
                      {Object.keys(columnConditions).length > 0 && (
                        <div className="inline-block bg-muted px-4 py-2 rounded-lg">
                          <p className="text-xs font-medium text-muted-foreground mb-1">Активные фильтры:</p>
                          <div className="space-y-1">
                            {Object.entries(columnConditions).map(([colId, condition]) => {
                              if (condition.type === 'numeric') {
                                const operatorText = {
                                  'greater': 'больше',
                                  'less': 'меньше',
                                  'equal': 'равно',
                                  'between': 'между'
                                }[condition.operator];
                                return (
                                  <p key={colId} className="text-xs text-foreground">
                                    <span className="font-semibold">{colId}</span>: {operatorText} {condition.value}
                                    {condition.operator === 'between' && ` - ${condition.valueTo}`}
                                  </p>
                                );
                              }
                              return null;
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="text-muted-foreground">No {activeTab} selected in this report</p>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
  );
}
