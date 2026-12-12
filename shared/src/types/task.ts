export type TaskSource =
  | 'manual'
  | 'chaoxing'
  | 'zhihuishu'
  | 'icourse163'
  | 'yuketang'
  | 'pta'
  | 'other';

export type TaskPriority = 'low' | 'medium' | 'high';

export type TaskStatus = 'todo' | 'in_progress' | 'done';

export type TaskUrgency =
  | 'overdue'
  | 'urgent'
  | 'soon'
  | 'upcoming'
  | 'normal'
  | 'none'
  | 'done';

export interface CreateTaskInput {
  title: string;
  courseName?: string;
  dueAt?: string | null;
  priority?: TaskPriority;
  url?: string | null;
  description?: string | null;
  subtasks?: string[];
}

export interface UpdateTaskInput {
  title?: string;
  courseName?: string;
  dueAt?: string | null;
  priority?: TaskPriority;
  status?: TaskStatus;
  url?: string | null;
  description?: string | null;
}

export interface Subtask {
  id: string;
  taskId: string;
  title: string;
  completed: boolean;
  sortOrder: number;
}

export interface Task {
  id: string;
  source: TaskSource;
  externalId: string | null;
  title: string;
  courseName: string;
  dueAt: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  url: string | null;
  description: string | null;
  subtasks: Subtask[];
  createdAt: string;
  updatedAt: string;
}

export interface ExternalTaskInput {
  externalId: string;
  title: string;
  courseName: string;
  dueAt: string | null;
  priority?: TaskPriority;
  status?: TaskStatus;
  expired?: boolean;
  url?: string | null;
  description?: string | null;
}
