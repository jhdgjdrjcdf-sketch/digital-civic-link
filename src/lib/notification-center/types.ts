export type NotificationCategory =
  | "general"
  | "news"
  | "academy"
  | "events"
  | "membership"
  | "polls"
  | "system"
  | "security";

export type NotificationAudience =
  | "all_users"
  | "members"
  | "new_members"
  | "students"
  | "instructors"
  | "administrators"
  | "specific_users"
  | "governorate";

export type NotificationEventClass = "optional" | "mandatory";

export type NotificationCampaignStatus =
  | "draft"
  | "scheduled"
  | "sending"
  | "sent"
  | "cancelled"
  | "failed";

export interface NotificationCampaign {
  id: string;
  title: string;
  body: string;
  category: NotificationCategory;
  event_class: NotificationEventClass;
  audience_type: NotificationAudience;
  audience_filters: Record<string, unknown>;
  action_url: string | null;
  status: NotificationCampaignStatus;
  scheduled_at: string | null;
  sent_at: string | null;
  estimated_recipients: number;
  recipient_count: number;
  delivered_count: number;
  skipped_count: number;
  failed_count: number;
  last_error: string | null;
  recipient_cursor: string | null;
  created_at: string;
}

export interface UserNotification {
  id: string;
  campaign_id: string | null;
  user_id: string;
  title: string;
  body: string;
  category: NotificationCategory;
  event_class: NotificationEventClass;
  action_url: string | null;
  created_at: string;
  read_at: string | null;
  archived_at: string | null;
}

export const NOTIFICATION_CATEGORY_LABELS: Record<NotificationCategory, string> = {
  general: "إعلان عام",
  news: "الأخبار والبيانات",
  academy: "الأكاديمية",
  events: "الفعاليات",
  membership: "العضويات",
  polls: "الاستفتاءات",
  system: "تحديثات النظام",
  security: "الأمان",
};

export const NOTIFICATION_AUDIENCE_LABELS: Record<NotificationAudience, string> = {
  all_users: "جميع المستخدمين",
  members: "الأعضاء",
  new_members: "الأعضاء الجدد",
  students: "الطلاب",
  instructors: "المدربون",
  administrators: "المسؤولون",
  specific_users: "مستخدمون محددون",
  governorate: "حسب المحافظة",
};


/** Minimal generated-style Supabase schema for CNC-only access. */
export type CncJson =
  | string
  | number
  | boolean
  | null
  | { [key: string]: CncJson | undefined }
  | CncJson[];

type CncTable<Row> = {
  Row: Row;
  Insert: Partial<Row>;
  Update: Partial<Row>;
  Relationships: [];
};

export interface CncDatabase {
  public: {
    Tables: {
      notification_campaigns: CncTable<NotificationCampaign & {
        audience_filters: Record<string, unknown>;
        created_by: string;
        updated_at: string;
      }>;
      user_notifications: CncTable<UserNotification>;
      notification_preferences: CncTable<{
        user_id: string;
        category: NotificationCategory;
        in_app_enabled: boolean;
        web_push_enabled: boolean;
        updated_at: string;
      }>;
    };
    Views: Record<never, never>;
    Functions: {
      cnc_preview_audience: {
        Args: {
          p_audience_type: NotificationAudience;
          p_audience_filters?: CncJson;
          p_category?: NotificationCategory;
          p_event_class?: NotificationEventClass;
        };
        Returns: number;
      };
      cnc_create_campaign: {
        Args: {
          p_title: string;
          p_body: string;
          p_category: NotificationCategory;
          p_audience_type: NotificationAudience;
          p_audience_filters?: CncJson;
          p_action_url?: string | null;
          p_scheduled_at?: string | null;
          p_send_now?: boolean;
          p_event_class?: NotificationEventClass;
        };
        Returns: string;
      };
      cnc_cancel_campaign: {
        Args: { p_campaign_id: string };
        Returns: boolean;
      };
      cnc_dispatch_due_campaigns: {
        Args: Record<PropertyKey, never>;
        Returns: number;
      };
      cnc_worker_health: {
        Args: Record<PropertyKey, never>;
        Returns: CncJson;
      };
    };
    Enums: Record<never, never>;
    CompositeTypes: Record<never, never>;
  };
}
