export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  public: {
    Tables: {
      admin_audit: {
        Row: {
          action: string
          actor_email: string | null
          actor_id: string | null
          at: string
          id: number
          target_email: string | null
          target_id: string | null
          via: string
        }
        Insert: {
          action: string
          actor_email?: string | null
          actor_id?: string | null
          at?: string
          id?: never
          target_email?: string | null
          target_id?: string | null
          via?: string
        }
        Update: {
          action?: string
          actor_email?: string | null
          actor_id?: string | null
          at?: string
          id?: never
          target_email?: string | null
          target_id?: string | null
          via?: string
        }
        Relationships: []
      }
      admin_users: {
        Row: {
          created_at: string
          created_by: string
          note: string | null
          user_id: string
        }
        Insert: {
          created_at?: string
          created_by?: string
          note?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          created_by?: string
          note?: string | null
          user_id?: string
        }
        Relationships: []
      }
      checkout_login_redemptions: {
        Row: {
          redeemed_at: string
          session_hash: string
        }
        Insert: {
          redeemed_at?: string
          session_hash: string
        }
        Update: {
          redeemed_at?: string
          session_hash?: string
        }
        Relationships: []
      }
      customer_messages: {
        Row: {
          author_id: string | null
          author_kind: string
          body: string
          created_at: string
          customer_id: string
          id: string
          read_at: string | null
        }
        Insert: {
          author_id?: string | null
          author_kind: string
          body: string
          created_at?: string
          customer_id: string
          id?: string
          read_at?: string | null
        }
        Update: {
          author_id?: string | null
          author_kind?: string
          body?: string
          created_at?: string
          customer_id?: string
          id?: string
          read_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "customer_messages_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_notes: {
        Row: {
          author_id: string | null
          body: string
          created_at: string
          customer_id: string
          id: string
        }
        Insert: {
          author_id?: string | null
          body: string
          created_at?: string
          customer_id: string
          id?: string
        }
        Update: {
          author_id?: string | null
          body?: string
          created_at?: string
          customer_id?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "customer_notes_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_progress_items: {
        Row: {
          completed_steps: number
          created_at: string
          customer_id: string
          id: string
          label: string
          note: string | null
          percent_label: string
          sort_order: number
          status_label: string
          total_steps: number
          updated_at: string
        }
        Insert: {
          completed_steps?: number
          created_at?: string
          customer_id: string
          id?: string
          label: string
          note?: string | null
          percent_label: string
          sort_order?: number
          status_label: string
          total_steps?: number
          updated_at?: string
        }
        Update: {
          completed_steps?: number
          created_at?: string
          customer_id?: string
          id?: string
          label?: string
          note?: string | null
          percent_label?: string
          sort_order?: number
          status_label?: string
          total_steps?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "customer_progress_items_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_sprint_items: {
        Row: {
          created_at: string
          customer_id: string
          detail: string
          id: string
          item_date: string
          sort_order: number
          status: string
          title: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          customer_id: string
          detail: string
          id?: string
          item_date: string
          sort_order?: number
          status: string
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          customer_id?: string
          detail?: string
          id?: string
          item_date?: string
          sort_order?: number
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "customer_sprint_items_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_updates: {
        Row: {
          body: string
          created_at: string
          customer_id: string
          id: string
          kind: string
          link_url: string | null
          read_at: string | null
          title: string
        }
        Insert: {
          body: string
          created_at?: string
          customer_id: string
          id?: string
          kind?: string
          link_url?: string | null
          read_at?: string | null
          title: string
        }
        Update: {
          body?: string
          created_at?: string
          customer_id?: string
          id?: string
          kind?: string
          link_url?: string | null
          read_at?: string | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "customer_updates_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      customers: {
        Row: {
          company_name: string | null
          country: string | null
          created_at: string
          email: string
          full_name: string | null
          id: string
          improvements: string | null
          next_billing_date: string | null
          phone: string | null
          plan_id: string
          practice_lead: string | null
          status: string
          stripe_cancel_at_period_end: boolean | null
          stripe_current_period_end: string | null
          stripe_customer_id: string | null
          stripe_subscription_id: string | null
          stripe_subscription_status: string | null
          stripe_synced_at: string | null
          target_market: string | null
          updated_at: string
          website: string | null
        }
        Insert: {
          company_name?: string | null
          country?: string | null
          created_at?: string
          email: string
          full_name?: string | null
          id: string
          improvements?: string | null
          next_billing_date?: string | null
          phone?: string | null
          plan_id: string
          practice_lead?: string | null
          status?: string
          stripe_cancel_at_period_end?: boolean | null
          stripe_current_period_end?: string | null
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          stripe_subscription_status?: string | null
          stripe_synced_at?: string | null
          target_market?: string | null
          updated_at?: string
          website?: string | null
        }
        Update: {
          company_name?: string | null
          country?: string | null
          created_at?: string
          email?: string
          full_name?: string | null
          id?: string
          improvements?: string | null
          next_billing_date?: string | null
          phone?: string | null
          plan_id?: string
          practice_lead?: string | null
          status?: string
          stripe_cancel_at_period_end?: boolean | null
          stripe_current_period_end?: string | null
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          stripe_subscription_status?: string | null
          stripe_synced_at?: string | null
          target_market?: string | null
          updated_at?: string
          website?: string | null
        }
        Relationships: []
      }
      enquiries: {
        Row: {
          company: string | null
          created_at: string
          email: string
          email_delivered: boolean
          id: string
          journey: string | null
          message: string
          name: string
          need: string | null
          notes: string | null
          status: string
          updated_at: string
        }
        Insert: {
          company?: string | null
          created_at?: string
          email: string
          email_delivered?: boolean
          id?: string
          journey?: string | null
          message: string
          name: string
          need?: string | null
          notes?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          company?: string | null
          created_at?: string
          email?: string
          email_delivered?: boolean
          id?: string
          journey?: string | null
          message?: string
          name?: string
          need?: string | null
          notes?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      plans: {
        Row: {
          billing_period: string
          capabilities: Json
          capabilities_label: string
          created_at: string
          description: string
          highlighted: boolean
          id: string
          name: string
          price_label: string
          sort_order: number
          specs: Json
          stripe_price_id: string | null
          tier_label: string
          updated_at: string
        }
        Insert: {
          billing_period: string
          capabilities?: Json
          capabilities_label: string
          created_at?: string
          description: string
          highlighted?: boolean
          id: string
          name: string
          price_label: string
          sort_order?: number
          specs?: Json
          stripe_price_id?: string | null
          tier_label: string
          updated_at?: string
        }
        Update: {
          billing_period?: string
          capabilities?: Json
          capabilities_label?: string
          created_at?: string
          description?: string
          highlighted?: boolean
          id?: string
          name?: string
          price_label?: string
          sort_order?: number
          specs?: Json
          stripe_price_id?: string | null
          tier_label?: string
          updated_at?: string
        }
        Relationships: []
      }
      rate_limit_buckets: {
        Row: {
          bucket: string
          hits: number
          window_started_at: string
        }
        Insert: {
          bucket: string
          hits: number
          window_started_at: string
        }
        Update: {
          bucket?: string
          hits?: number
          window_started_at?: string
        }
        Relationships: []
      }
      seo_audit_reports: {
        Row: {
          created_at: string
          page: string
          performance: Json | null
          report: Json
        }
        Insert: {
          created_at?: string
          page: string
          performance?: Json | null
          report: Json
        }
        Update: {
          created_at?: string
          page?: string
          performance?: Json | null
          report?: Json
        }
        Relationships: []
      }
      seo_audit_submissions: {
        Row: {
          created_at: string
          detail: string | null
          duration_ms: number | null
          final_url: string | null
          host: string
          id: number
          outcome: string
          score: number | null
          url: string
        }
        Insert: {
          created_at?: string
          detail?: string | null
          duration_ms?: number | null
          final_url?: string | null
          host: string
          id?: never
          outcome: string
          score?: number | null
          url: string
        }
        Update: {
          created_at?: string
          detail?: string | null
          duration_ms?: number | null
          final_url?: string | null
          host?: string
          id?: never
          outcome?: string
          score?: number | null
          url?: string
        }
        Relationships: []
      }
      stripe_events: {
        Row: {
          attempts: number
          id: string
          last_error: string | null
          livemode: boolean
          locked_until: string | null
          outcome: string | null
          processed_at: string | null
          received_at: string
          stripe_created_at: string
          type: string
        }
        Insert: {
          attempts?: number
          id: string
          last_error?: string | null
          livemode: boolean
          locked_until?: string | null
          outcome?: string | null
          processed_at?: string | null
          received_at?: string
          stripe_created_at: string
          type: string
        }
        Update: {
          attempts?: number
          id?: string
          last_error?: string | null
          livemode?: boolean
          locked_until?: string | null
          outcome?: string | null
          processed_at?: string | null
          received_at?: string
          stripe_created_at?: string
          type?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      admin_grant: { Args: { p_email: string }; Returns: string }
      admin_list: {
        Args: never
        Returns: {
          added_at: string
          added_by: string
          email: string
          has_mfa: boolean
          last_sign_in_at: string
          user_id: string
        }[]
      }
      admin_revoke: { Args: { p_user_id: string }; Returns: string }
      apply_stripe_subscription_state: {
        Args: {
          p_cancel_at_period_end: boolean
          p_current_period_end: string
          p_observed_at: string
          p_status: string
          p_stripe_status: string
          p_subscription_id: string
        }
        Returns: string
      }
      article_redirect: { Args: { p_slug: string }; Returns: string }
      begin_stripe_event: {
        Args: {
          p_created: string
          p_id: string
          p_lease_seconds?: number
          p_livemode: boolean
          p_type: string
        }
        Returns: string
      }
      consume_rate_limit: {
        Args: { p_bucket: string; p_limit: number; p_window_seconds: number }
        Returns: boolean
      }
      custom_access_token_hook: { Args: { event: Json }; Returns: Json }
      fail_stripe_event: {
        Args: { p_error: string; p_id: string }
        Returns: undefined
      }
      finish_stripe_event: {
        Args: { p_id: string; p_outcome: string }
        Returns: undefined
      }
      is_admin: { Args: never; Returns: boolean }
      mark_messages_read: { Args: { p_customer_id: string }; Returns: number }
      mark_updates_read: { Args: never; Returns: number }
      published_article: { Args: { p_slug: string }; Returns: Json }
      published_articles: { Args: never; Returns: Json }
      published_document: { Args: { p_key: string }; Returns: Json }
      published_documents: { Args: { p_keys: string[] }; Returns: Json }
      revoke_user_sessions: { Args: { p_user_id: string }; Returns: number }
      sitemap_entries: { Args: never; Returns: Json }
      update_own_customer_profile: {
        Args: {
          p_company_name: string
          p_full_name: string
          p_phone: string
          p_website: string
        }
        Returns: boolean
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const

