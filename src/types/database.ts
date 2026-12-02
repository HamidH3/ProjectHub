export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      activity_logs: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          entity_id: string | null
          entity_type: string | null
          id: number
          metadata: NonNullable<Json>
          project_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: never
          metadata?: NonNullable<Json>
          project_id?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: never
          metadata?: NonNullable<Json>
          project_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "activity_logs_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      app_settings: {
        Row: {
          app_name: string
          id: boolean
          require_mfa_for_all: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          app_name?: string
          id?: boolean
          require_mfa_for_all?: boolean
          updated_at?: string
        }
        Update: {
          app_name?: string
          id?: boolean
          require_mfa_for_all?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      calendar_connections: {
        Row: {
          created_at: string
          id: string
          kind: string
          label: string | null
          last_error: string | null
          last_synced_at: string | null
          secret: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          kind: string
          label?: string | null
          last_error?: string | null
          last_synced_at?: string | null
          secret: string
          status?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          label?: string | null
          last_error?: string | null
          last_synced_at?: string | null
          secret?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "calendar_connections_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      conversation_key_versions: {
        Row: {
          conversation_id: string
          created_at: string
          created_by: string | null
          version: number
        }
        ComputedFields: never
        Insert: {
          conversation_id: string
          created_at?: string
          created_by?: string | null
          version: number
        }
        Update: {
          conversation_id?: string
          created_at?: string
          created_by?: string | null
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "conversation_key_versions_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversation_key_versions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      conversation_keys: {
        Row: {
          conversation_id: string
          created_at: string
          iv: string
          recipient_key: number
          user_id: string
          version: number
          wrapped_by: string
          wrapped_by_key: number
          wrapped_key: string
        }
        ComputedFields: never
        Insert: {
          conversation_id: string
          created_at?: string
          iv: string
          recipient_key: number
          user_id: string
          version: number
          wrapped_by: string
          wrapped_by_key: number
          wrapped_key: string
        }
        Update: {
          conversation_id?: string
          created_at?: string
          iv?: string
          recipient_key?: number
          user_id?: string
          version?: number
          wrapped_by?: string
          wrapped_by_key?: number
          wrapped_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "conversation_keys_conversation_id_version_fkey"
            columns: ["conversation_id", "version"]
            isOneToOne: false
            referencedRelation: "conversation_key_versions"
            referencedColumns: ["conversation_id", "version"]
          },
          {
            foreignKeyName: "conversation_keys_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversation_keys_wrapped_by_fkey"
            columns: ["wrapped_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      conversation_members: {
        Row: {
          added_by: string | null
          conversation_id: string
          joined_at: string
          last_read_at: string
          muted: boolean
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          added_by?: string | null
          conversation_id: string
          joined_at?: string
          last_read_at?: string
          muted?: boolean
          role?: string
          user_id: string
        }
        Update: {
          added_by?: string | null
          conversation_id?: string
          joined_at?: string
          last_read_at?: string
          muted?: boolean
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "conversation_members_added_by_fkey"
            columns: ["added_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversation_members_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversation_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      conversations: {
        Row: {
          created_at: string
          created_by: string | null
          direct_pair: string | null
          id: string
          kind: string
          last_message_at: string | null
          min_key_version: number
          project_id: string | null
          title: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          direct_pair?: string | null
          id?: string
          kind: string
          last_message_at?: string | null
          min_key_version?: number
          project_id?: string | null
          title?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          direct_pair?: string | null
          id?: string
          kind?: string
          last_message_at?: string | null
          min_key_version?: number
          project_id?: string | null
          title?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "conversations_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversations_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: true
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_account_projects: {
        Row: {
          account_id: string
          created_at: string
          created_by: string | null
          project_id: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          created_at?: string
          created_by?: string | null
          project_id: string
        }
        Update: {
          account_id?: string
          created_at?: string
          created_by?: string | null
          project_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_account_projects_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "crm_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_account_projects_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_account_projects_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_accounts: {
        Row: {
          address: string | null
          archived_at: string | null
          created_at: string
          created_by: string | null
          email: string | null
          id: string
          last_interaction_at: string | null
          name: string
          name_key: string | null
          notes: string | null
          owner_id: string | null
          phone: string | null
          status: Database["public"]["Enums"]["crm_account_status"]
          updated_at: string
          vertical: Database["public"]["Enums"]["crm_vertical"] | null
          website: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          archived_at?: string | null
          created_at?: string
          created_by?: string | null
          email?: string | null
          id?: string
          last_interaction_at?: string | null
          name: string
          name_key?: never
          notes?: string | null
          owner_id?: string | null
          phone?: string | null
          status?: Database["public"]["Enums"]["crm_account_status"]
          updated_at?: string
          vertical?: Database["public"]["Enums"]["crm_vertical"] | null
          website?: string | null
        }
        Update: {
          address?: string | null
          archived_at?: string | null
          created_at?: string
          created_by?: string | null
          email?: string | null
          id?: string
          last_interaction_at?: string | null
          name?: string
          name_key?: never
          notes?: string | null
          owner_id?: string | null
          phone?: string | null
          status?: Database["public"]["Enums"]["crm_account_status"]
          updated_at?: string
          vertical?: Database["public"]["Enums"]["crm_vertical"] | null
          website?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "crm_accounts_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_accounts_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_activities: {
        Row: {
          account_id: string | null
          assigned_to: string | null
          completed_at: string | null
          contact_id: string | null
          created_at: string
          created_by: string | null
          delivery_id: string | null
          description: string | null
          due_date: string | null
          due_time: string | null
          id: string
          issue_id: string | null
          opportunity_id: string | null
          status: Database["public"]["Enums"]["crm_activity_status"]
          title: string
          type: Database["public"]["Enums"]["crm_activity_type"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_id?: string | null
          assigned_to?: string | null
          completed_at?: string | null
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          delivery_id?: string | null
          description?: string | null
          due_date?: string | null
          due_time?: string | null
          id?: string
          issue_id?: string | null
          opportunity_id?: string | null
          status?: Database["public"]["Enums"]["crm_activity_status"]
          title: string
          type?: Database["public"]["Enums"]["crm_activity_type"]
          updated_at?: string
        }
        Update: {
          account_id?: string | null
          assigned_to?: string | null
          completed_at?: string | null
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          delivery_id?: string | null
          description?: string | null
          due_date?: string | null
          due_time?: string | null
          id?: string
          issue_id?: string | null
          opportunity_id?: string | null
          status?: Database["public"]["Enums"]["crm_activity_status"]
          title?: string
          type?: Database["public"]["Enums"]["crm_activity_type"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_activities_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "crm_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_activities_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_activities_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "crm_contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_activities_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_activities_delivery_id_fkey"
            columns: ["delivery_id"]
            isOneToOne: false
            referencedRelation: "crm_deliveries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_activities_issue_id_fkey"
            columns: ["issue_id"]
            isOneToOne: false
            referencedRelation: "crm_issues"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_activities_opportunity_id_fkey"
            columns: ["opportunity_id"]
            isOneToOne: false
            referencedRelation: "crm_opportunities"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_contacts: {
        Row: {
          account_id: string | null
          created_at: string
          created_by: string | null
          decision_maker: boolean
          email: string | null
          first_name: string
          id: string
          job_title: string | null
          last_interaction_at: string | null
          last_name: string
          notes: string | null
          owner_id: string | null
          phone: string | null
          role: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_id?: string | null
          created_at?: string
          created_by?: string | null
          decision_maker?: boolean
          email?: string | null
          first_name?: string
          id?: string
          job_title?: string | null
          last_interaction_at?: string | null
          last_name?: string
          notes?: string | null
          owner_id?: string | null
          phone?: string | null
          role?: string | null
          updated_at?: string
        }
        Update: {
          account_id?: string | null
          created_at?: string
          created_by?: string | null
          decision_maker?: boolean
          email?: string | null
          first_name?: string
          id?: string
          job_title?: string | null
          last_interaction_at?: string | null
          last_name?: string
          notes?: string | null
          owner_id?: string | null
          phone?: string | null
          role?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_contacts_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "crm_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_contacts_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_contacts_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_deliveries: {
        Row: {
          account_id: string
          completed_at: string | null
          confirmed_lead_time: string | null
          created_at: string
          created_by: string | null
          distributor: Database["public"]["Enums"]["crm_distributor"] | null
          engagement_type: Database["public"]["Enums"]["crm_engagement"] | null
          handoff_date: string | null
          id: string
          install_date: string | null
          installer: string | null
          kickoff_date: string | null
          notes: string | null
          opportunity_id: string | null
          order_date: string | null
          owner_id: string | null
          proposal_template_ver: string | null
          retainer_review_date: string | null
          sow_template_ver: string | null
          stage: Database["public"]["Enums"]["crm_delivery_stage"]
          updated_at: string
          warranty_commissioned:
            | Database["public"]["Enums"]["crm_yes_no"]
            | null
        }
        ComputedFields: never
        Insert: {
          account_id: string
          completed_at?: string | null
          confirmed_lead_time?: string | null
          created_at?: string
          created_by?: string | null
          distributor?: Database["public"]["Enums"]["crm_distributor"] | null
          engagement_type?: Database["public"]["Enums"]["crm_engagement"] | null
          handoff_date?: string | null
          id?: string
          install_date?: string | null
          installer?: string | null
          kickoff_date?: string | null
          notes?: string | null
          opportunity_id?: string | null
          order_date?: string | null
          owner_id?: string | null
          proposal_template_ver?: string | null
          retainer_review_date?: string | null
          sow_template_ver?: string | null
          stage?: Database["public"]["Enums"]["crm_delivery_stage"]
          updated_at?: string
          warranty_commissioned?:
            | Database["public"]["Enums"]["crm_yes_no"]
            | null
        }
        Update: {
          account_id?: string
          completed_at?: string | null
          confirmed_lead_time?: string | null
          created_at?: string
          created_by?: string | null
          distributor?: Database["public"]["Enums"]["crm_distributor"] | null
          engagement_type?: Database["public"]["Enums"]["crm_engagement"] | null
          handoff_date?: string | null
          id?: string
          install_date?: string | null
          installer?: string | null
          kickoff_date?: string | null
          notes?: string | null
          opportunity_id?: string | null
          order_date?: string | null
          owner_id?: string | null
          proposal_template_ver?: string | null
          retainer_review_date?: string | null
          sow_template_ver?: string | null
          stage?: Database["public"]["Enums"]["crm_delivery_stage"]
          updated_at?: string
          warranty_commissioned?:
            | Database["public"]["Enums"]["crm_yes_no"]
            | null
        }
        Relationships: [
          {
            foreignKeyName: "crm_deliveries_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "crm_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_deliveries_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_deliveries_opportunity_id_fkey"
            columns: ["opportunity_id"]
            isOneToOne: true
            referencedRelation: "crm_opportunities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_deliveries_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_delivery_projects: {
        Row: {
          created_at: string
          created_by: string | null
          delivery_id: string
          project_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          delivery_id: string
          project_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          delivery_id?: string
          project_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_delivery_projects_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_delivery_projects_delivery_id_fkey"
            columns: ["delivery_id"]
            isOneToOne: false
            referencedRelation: "crm_deliveries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_delivery_projects_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_discussions: {
        Row: {
          account_id: string | null
          conversation_id: string
          created_at: string
          created_by: string | null
          delivery_id: string | null
          id: string
          issue_id: string | null
          opportunity_id: string | null
        }
        ComputedFields: never
        Insert: {
          account_id?: string | null
          conversation_id: string
          created_at?: string
          created_by?: string | null
          delivery_id?: string | null
          id?: string
          issue_id?: string | null
          opportunity_id?: string | null
        }
        Update: {
          account_id?: string | null
          conversation_id?: string
          created_at?: string
          created_by?: string | null
          delivery_id?: string | null
          id?: string
          issue_id?: string | null
          opportunity_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "crm_discussions_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "crm_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_discussions_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_discussions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_discussions_delivery_id_fkey"
            columns: ["delivery_id"]
            isOneToOne: false
            referencedRelation: "crm_deliveries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_discussions_issue_id_fkey"
            columns: ["issue_id"]
            isOneToOne: false
            referencedRelation: "crm_issues"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_discussions_opportunity_id_fkey"
            columns: ["opportunity_id"]
            isOneToOne: false
            referencedRelation: "crm_opportunities"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_email_links: {
        Row: {
          account_id: string | null
          contact_id: string | null
          created_at: string
          created_by: string | null
          id: string
          message_id: string
          opportunity_id: string | null
          sender: string | null
          sent_at: string | null
          subject: string | null
          web_link: string | null
        }
        ComputedFields: never
        Insert: {
          account_id?: string | null
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          message_id: string
          opportunity_id?: string | null
          sender?: string | null
          sent_at?: string | null
          subject?: string | null
          web_link?: string | null
        }
        Update: {
          account_id?: string | null
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          message_id?: string
          opportunity_id?: string | null
          sender?: string | null
          sent_at?: string | null
          subject?: string | null
          web_link?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "crm_email_links_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "crm_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_email_links_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "crm_contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_email_links_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_email_links_opportunity_id_fkey"
            columns: ["opportunity_id"]
            isOneToOne: false
            referencedRelation: "crm_opportunities"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_history: {
        Row: {
          account_id: string | null
          action: string
          actor_id: string | null
          changes: Json | null
          created_at: string
          entity_id: string
          entity_type: string
          id: number
          label: string | null
        }
        ComputedFields: never
        Insert: {
          account_id?: string | null
          action: string
          actor_id?: string | null
          changes?: Json | null
          created_at?: string
          entity_id: string
          entity_type: string
          id?: never
          label?: string | null
        }
        Update: {
          account_id?: string | null
          action?: string
          actor_id?: string | null
          changes?: Json | null
          created_at?: string
          entity_id?: string
          entity_type?: string
          id?: never
          label?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "crm_history_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "crm_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_history_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_issues: {
        Row: {
          account_id: string
          assigned_to: string | null
          created_at: string
          created_by: string | null
          delivery_id: string | null
          description: string
          id: string
          logged_on: string
          opportunity_id: string | null
          project_id: string | null
          resolution_notes: string | null
          resolved_on: string | null
          severity: Database["public"]["Enums"]["crm_severity"]
          source: Database["public"]["Enums"]["crm_issue_source"] | null
          status: Database["public"]["Enums"]["crm_issue_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          assigned_to?: string | null
          created_at?: string
          created_by?: string | null
          delivery_id?: string | null
          description: string
          id?: string
          logged_on?: string
          opportunity_id?: string | null
          project_id?: string | null
          resolution_notes?: string | null
          resolved_on?: string | null
          severity?: Database["public"]["Enums"]["crm_severity"]
          source?: Database["public"]["Enums"]["crm_issue_source"] | null
          status?: Database["public"]["Enums"]["crm_issue_status"]
          updated_at?: string
        }
        Update: {
          account_id?: string
          assigned_to?: string | null
          created_at?: string
          created_by?: string | null
          delivery_id?: string | null
          description?: string
          id?: string
          logged_on?: string
          opportunity_id?: string | null
          project_id?: string | null
          resolution_notes?: string | null
          resolved_on?: string | null
          severity?: Database["public"]["Enums"]["crm_severity"]
          source?: Database["public"]["Enums"]["crm_issue_source"] | null
          status?: Database["public"]["Enums"]["crm_issue_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_issues_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "crm_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_issues_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_issues_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_issues_delivery_id_fkey"
            columns: ["delivery_id"]
            isOneToOne: false
            referencedRelation: "crm_deliveries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_issues_opportunity_id_fkey"
            columns: ["opportunity_id"]
            isOneToOne: false
            referencedRelation: "crm_opportunities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_issues_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_opportunities: {
        Row: {
          account_id: string
          close_reason: Database["public"]["Enums"]["crm_close_reason"] | null
          closed_at: string | null
          created_at: string
          created_by: string | null
          entered_on: string
          est_value: number | null
          expected_close_date: string | null
          id: string
          next_action: string | null
          next_action_date: string | null
          notes: string | null
          one_off_value: number | null
          owner_id: string | null
          qualification: Database["public"]["Enums"]["crm_qualification"] | null
          recurring_period: Database["public"]["Enums"]["crm_period"] | null
          recurring_term_months: number | null
          recurring_value: number | null
          source: Database["public"]["Enums"]["crm_source"] | null
          stage: Database["public"]["Enums"]["crm_stage"]
          stage_changed_at: string
          title: string | null
          updated_at: string
          value_note: string | null
          vertical: Database["public"]["Enums"]["crm_vertical"] | null
          wedge_fit: Database["public"]["Enums"]["crm_wedge"] | null
        }
        ComputedFields: never
        Insert: {
          account_id: string
          close_reason?: Database["public"]["Enums"]["crm_close_reason"] | null
          closed_at?: string | null
          created_at?: string
          created_by?: string | null
          entered_on?: string
          est_value?: never
          expected_close_date?: string | null
          id?: string
          next_action?: string | null
          next_action_date?: string | null
          notes?: string | null
          one_off_value?: number | null
          owner_id?: string | null
          qualification?:
            | Database["public"]["Enums"]["crm_qualification"]
            | null
          recurring_period?: Database["public"]["Enums"]["crm_period"] | null
          recurring_term_months?: number | null
          recurring_value?: number | null
          source?: Database["public"]["Enums"]["crm_source"] | null
          stage?: Database["public"]["Enums"]["crm_stage"]
          stage_changed_at?: string
          title?: string | null
          updated_at?: string
          value_note?: string | null
          vertical?: Database["public"]["Enums"]["crm_vertical"] | null
          wedge_fit?: Database["public"]["Enums"]["crm_wedge"] | null
        }
        Update: {
          account_id?: string
          close_reason?: Database["public"]["Enums"]["crm_close_reason"] | null
          closed_at?: string | null
          created_at?: string
          created_by?: string | null
          entered_on?: string
          est_value?: never
          expected_close_date?: string | null
          id?: string
          next_action?: string | null
          next_action_date?: string | null
          notes?: string | null
          one_off_value?: number | null
          owner_id?: string | null
          qualification?:
            | Database["public"]["Enums"]["crm_qualification"]
            | null
          recurring_period?: Database["public"]["Enums"]["crm_period"] | null
          recurring_term_months?: number | null
          recurring_value?: number | null
          source?: Database["public"]["Enums"]["crm_source"] | null
          stage?: Database["public"]["Enums"]["crm_stage"]
          stage_changed_at?: string
          title?: string | null
          updated_at?: string
          value_note?: string | null
          vertical?: Database["public"]["Enums"]["crm_vertical"] | null
          wedge_fit?: Database["public"]["Enums"]["crm_wedge"] | null
        }
        Relationships: [
          {
            foreignKeyName: "crm_opportunities_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "crm_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_opportunities_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_opportunities_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_opportunity_contacts: {
        Row: {
          contact_id: string
          is_primary: boolean
          opportunity_id: string
        }
        ComputedFields: never
        Insert: {
          contact_id: string
          is_primary?: boolean
          opportunity_id: string
        }
        Update: {
          contact_id?: string
          is_primary?: boolean
          opportunity_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_opportunity_contacts_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "crm_contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_opportunity_contacts_opportunity_id_fkey"
            columns: ["opportunity_id"]
            isOneToOne: false
            referencedRelation: "crm_opportunities"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_opportunity_projects: {
        Row: {
          created_at: string
          created_by: string | null
          opportunity_id: string
          project_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          opportunity_id: string
          project_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          opportunity_id?: string
          project_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_opportunity_projects_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_opportunity_projects_opportunity_id_fkey"
            columns: ["opportunity_id"]
            isOneToOne: false
            referencedRelation: "crm_opportunities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_opportunity_projects_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      files: {
        Row: {
          created_at: string
          folder_id: string | null
          id: string
          mime_type: string
          name: string
          project_id: string
          search: unknown
          size_bytes: number
          storage_path: string
          updated_at: string
          uploaded_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          folder_id?: string | null
          id?: string
          mime_type: string
          name: string
          project_id: string
          search?: never
          size_bytes: number
          storage_path: string
          updated_at?: string
          uploaded_by?: string | null
        }
        Update: {
          created_at?: string
          folder_id?: string | null
          id?: string
          mime_type?: string
          name?: string
          project_id?: string
          search?: never
          size_bytes?: number
          storage_path?: string
          updated_at?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "files_folder_id_fkey"
            columns: ["folder_id"]
            isOneToOne: false
            referencedRelation: "folders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "files_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "files_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      folders: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          name: string
          parent_id: string | null
          project_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          parent_id?: string | null
          project_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          parent_id?: string | null
          project_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "folders_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "folders_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "folders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "folders_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      hidden_note_writers: {
        Row: {
          created_at: string
          project_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          project_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          project_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "hidden_note_writers_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hidden_note_writers_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      invitations: {
        Row: {
          accepted_at: string | null
          created_at: string
          email: string
          expires_at: string
          full_name: string | null
          id: string
          invited_by: string | null
          last_sent_at: string
          project_ids: string[]
          revoked_at: string | null
          role: Database["public"]["Enums"]["app_role"]
          token_hash: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          created_at?: string
          email: string
          expires_at?: string
          full_name?: string | null
          id?: string
          invited_by?: string | null
          last_sent_at?: string
          project_ids?: string[]
          revoked_at?: string | null
          role?: Database["public"]["Enums"]["app_role"]
          token_hash?: string | null
          user_id?: string | null
        }
        Update: {
          accepted_at?: string | null
          created_at?: string
          email?: string
          expires_at?: string
          full_name?: string | null
          id?: string
          invited_by?: string | null
          last_sent_at?: string
          project_ids?: string[]
          revoked_at?: string | null
          role?: Database["public"]["Enums"]["app_role"]
          token_hash?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "invitations_invited_by_fkey"
            columns: ["invited_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invitations_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      key_backups: {
        Row: {
          encrypted_private_key: string
          iterations: number
          iv: string
          salt: string
          updated_at: string
          user_id: string
          version: number
        }
        ComputedFields: never
        Insert: {
          encrypted_private_key: string
          iterations: number
          iv: string
          salt: string
          updated_at?: string
          user_id: string
          version: number
        }
        Update: {
          encrypted_private_key?: string
          iterations?: number
          iv?: string
          salt?: string
          updated_at?: string
          user_id?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "key_backups_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      meeting_recordings: {
        Row: {
          bot_id: string | null
          claimed_at: string | null
          created_at: string
          created_by: string
          ended_at: string | null
          id: string
          meeting_url: string
          note_id: string | null
          project_id: string | null
          status: string
          status_detail: string | null
          summary_doc: Json | null
          summary_text: string | null
          summary_title: string | null
          title: string
          transcript_file_id: string | null
          transcript_text: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          bot_id?: string | null
          claimed_at?: string | null
          created_at?: string
          created_by: string
          ended_at?: string | null
          id?: string
          meeting_url: string
          note_id?: string | null
          project_id?: string | null
          status?: string
          status_detail?: string | null
          summary_doc?: Json | null
          summary_text?: string | null
          summary_title?: string | null
          title?: string
          transcript_file_id?: string | null
          transcript_text?: string | null
          updated_at?: string
        }
        Update: {
          bot_id?: string | null
          claimed_at?: string | null
          created_at?: string
          created_by?: string
          ended_at?: string | null
          id?: string
          meeting_url?: string
          note_id?: string | null
          project_id?: string | null
          status?: string
          status_detail?: string | null
          summary_doc?: Json | null
          summary_text?: string | null
          summary_title?: string | null
          title?: string
          transcript_file_id?: string | null
          transcript_text?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "meeting_recordings_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meeting_recordings_note_id_fkey"
            columns: ["note_id"]
            isOneToOne: false
            referencedRelation: "notes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meeting_recordings_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      meetings: {
        Row: {
          created_at: string
          created_by: string | null
          end_time: string | null
          id: string
          location: string | null
          meeting_date: string
          notes: string | null
          project_id: string
          search: unknown
          start_time: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          end_time?: string | null
          id?: string
          location?: string | null
          meeting_date: string
          notes?: string | null
          project_id: string
          search?: never
          start_time?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          end_time?: string | null
          id?: string
          location?: string | null
          meeting_date?: string
          notes?: string | null
          project_id?: string
          search?: never
          start_time?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "meetings_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meetings_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      message_reactions: {
        Row: {
          ciphertext: string
          conversation_id: string
          iv: string
          key_version: number
          message_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          ciphertext: string
          conversation_id: string
          iv: string
          key_version: number
          message_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          ciphertext?: string
          conversation_id?: string
          iv?: string
          key_version?: number
          message_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "message_reactions_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "message_reactions_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "message_reactions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      messages: {
        Row: {
          ciphertext: string | null
          conversation_id: string
          created_at: string
          deleted_at: string | null
          edited_at: string | null
          id: string
          iv: string
          key_version: number
          mentions: string[]
          reply_to: string | null
          sender_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ciphertext?: string | null
          conversation_id: string
          created_at?: string
          deleted_at?: string | null
          edited_at?: string | null
          id: string
          iv: string
          key_version: number
          mentions?: string[]
          reply_to?: string | null
          sender_id?: string | null
          updated_at?: string
        }
        Update: {
          ciphertext?: string | null
          conversation_id?: string
          created_at?: string
          deleted_at?: string | null
          edited_at?: string | null
          id?: string
          iv?: string
          key_version?: number
          mentions?: string[]
          reply_to?: string | null
          sender_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_reply_to_fkey"
            columns: ["reply_to"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      notes: {
        Row: {
          content: NonNullable<Json>
          content_text: string
          created_at: string
          created_by: string | null
          drawing: NonNullable<Json>
          id: string
          kind: string
          parent_id: string | null
          position: string
          preview: string | null
          project_id: string
          search: unknown
          title: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          content?: NonNullable<Json>
          content_text?: string
          created_at?: string
          created_by?: string | null
          drawing?: NonNullable<Json>
          id?: string
          kind?: string
          parent_id?: string | null
          position?: string
          preview?: never
          project_id: string
          search?: never
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          content?: NonNullable<Json>
          content_text?: string
          created_at?: string
          created_by?: string | null
          drawing?: NonNullable<Json>
          id?: string
          kind?: string
          parent_id?: string | null
          position?: string
          preview?: never
          project_id?: string
          search?: never
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notes_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notes_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "notes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notes_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notes_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          actor_id: string | null
          conversation_id: string | null
          created_at: string
          crm_id: string | null
          crm_type: string | null
          dedupe_key: string | null
          id: string
          kind: string
          message_id: string | null
          project_id: string | null
          read_at: string | null
          task_id: string | null
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          conversation_id?: string | null
          created_at?: string
          crm_id?: string | null
          crm_type?: string | null
          dedupe_key?: string | null
          id?: string
          kind: string
          message_id?: string | null
          project_id?: string | null
          read_at?: string | null
          task_id?: string | null
          title: string
          user_id: string
        }
        Update: {
          actor_id?: string | null
          conversation_id?: string | null
          created_at?: string
          crm_id?: string | null
          crm_type?: string | null
          dedupe_key?: string | null
          id?: string
          kind?: string
          message_id?: string | null
          project_id?: string | null
          read_at?: string | null
          task_id?: string | null
          title?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      outlook_events: {
        Row: {
          all_day: boolean
          connection_id: string
          ends_at: string
          external_id: string
          id: string
          join_url: string | null
          location: string | null
          project_id: string | null
          starts_at: string
          sync_run: string | null
          title: string
          updated_at: string
          user_id: string
          web_link: string | null
        }
        ComputedFields: never
        Insert: {
          all_day?: boolean
          connection_id: string
          ends_at: string
          external_id: string
          id?: string
          join_url?: string | null
          location?: string | null
          project_id?: string | null
          starts_at: string
          sync_run?: string | null
          title: string
          updated_at?: string
          user_id: string
          web_link?: string | null
        }
        Update: {
          all_day?: boolean
          connection_id?: string
          ends_at?: string
          external_id?: string
          id?: string
          join_url?: string | null
          location?: string | null
          project_id?: string | null
          starts_at?: string
          sync_run?: string | null
          title?: string
          updated_at?: string
          user_id?: string
          web_link?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "outlook_events_connection_id_fkey"
            columns: ["connection_id"]
            isOneToOne: false
            referencedRelation: "calendar_connections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "outlook_events_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "outlook_events_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_path: string | null
          can_create_projects: boolean
          can_use_crm: boolean
          can_use_crm_connector: boolean
          can_use_meeting_bot: boolean
          created_at: string
          full_name: string | null
          id: string
          must_change_password: boolean
          role: Database["public"]["Enums"]["app_role"]
          timezone: string
          updated_at: string
          username: string | null
        }
        ComputedFields: never
        Insert: {
          avatar_path?: string | null
          can_create_projects?: boolean
          can_use_crm?: boolean
          can_use_crm_connector?: boolean
          can_use_meeting_bot?: boolean
          created_at?: string
          full_name?: string | null
          id: string
          must_change_password?: boolean
          role?: Database["public"]["Enums"]["app_role"]
          timezone?: string
          updated_at?: string
          username?: string | null
        }
        Update: {
          avatar_path?: string | null
          can_create_projects?: boolean
          can_use_crm?: boolean
          can_use_crm_connector?: boolean
          can_use_meeting_bot?: boolean
          created_at?: string
          full_name?: string | null
          id?: string
          must_change_password?: boolean
          role?: Database["public"]["Enums"]["app_role"]
          timezone?: string
          updated_at?: string
          username?: string | null
        }
        Relationships: []
      }
      project_members: {
        Row: {
          added_by: string | null
          created_at: string
          project_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          added_by?: string | null
          created_at?: string
          project_id: string
          user_id: string
        }
        Update: {
          added_by?: string | null
          created_at?: string
          project_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_members_added_by_fkey"
            columns: ["added_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_members_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      project_views: {
        Row: {
          project_id: string
          user_id: string
          viewed_at: string
        }
        ComputedFields: never
        Insert: {
          project_id: string
          user_id: string
          viewed_at?: string
        }
        Update: {
          project_id?: string
          user_id?: string
          viewed_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_views_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_views_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      projects: {
        Row: {
          archived_at: string | null
          color: string
          created_at: string
          created_by: string | null
          deadline: string | null
          description: string | null
          icon: string | null
          id: string
          name: string
          position: string
          search: unknown
          start_date: string | null
          status: Database["public"]["Enums"]["project_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          color?: string
          created_at?: string
          created_by?: string | null
          deadline?: string | null
          description?: string | null
          icon?: string | null
          id?: string
          name: string
          position?: string
          search?: never
          start_date?: string | null
          status?: Database["public"]["Enums"]["project_status"]
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          color?: string
          created_at?: string
          created_by?: string | null
          deadline?: string | null
          description?: string | null
          icon?: string | null
          id?: string
          name?: string
          position?: string
          search?: never
          start_date?: string | null
          status?: Database["public"]["Enums"]["project_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "projects_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      rate_limits: {
        Row: {
          count: number
          key: string
          window_start: string
        }
        ComputedFields: never
        Insert: {
          count: number
          key: string
          window_start: string
        }
        Update: {
          count?: number
          key?: string
          window_start?: string
        }
        Relationships: []
      }
      tasks: {
        Row: {
          assignee_id: string | null
          assignee_ids: string[]
          completed_at: string | null
          created_at: string
          created_by: string | null
          description: string | null
          due_time: string | null
          id: string
          position: string
          priority: Database["public"]["Enums"]["task_priority"] | null
          project_id: string
          scheduled_date: string | null
          search: unknown
          status: Database["public"]["Enums"]["task_status"]
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assignee_id?: string | null
          assignee_ids?: string[]
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          due_time?: string | null
          id?: string
          position?: string
          priority?: Database["public"]["Enums"]["task_priority"] | null
          project_id: string
          scheduled_date?: string | null
          search?: never
          status?: Database["public"]["Enums"]["task_status"]
          title: string
          updated_at?: string
        }
        Update: {
          assignee_id?: string | null
          assignee_ids?: string[]
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          due_time?: string | null
          id?: string
          position?: string
          priority?: Database["public"]["Enums"]["task_priority"] | null
          project_id?: string
          scheduled_date?: string | null
          search?: never
          status?: Database["public"]["Enums"]["task_status"]
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tasks_assignee_id_fkey"
            columns: ["assignee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      user_keys: {
        Row: {
          created_at: string
          public_key: string
          user_id: string
          version: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          public_key: string
          user_id: string
          version: number
        }
        Update: {
          created_at?: string
          public_key?: string
          user_id?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "user_keys_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      file_overview: {
        Row: {
          file_id: string | null
          file_name: string | null
          folder: string | null
          folder_id: string | null
          mime_type: string | null
          project: string | null
          project_id: string | null
          size: string | null
          size_bytes: number | null
          storage_path: string | null
          uploaded_at: string | null
          uploaded_by: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "files_folder_id_fkey"
            columns: ["folder_id"]
            isOneToOne: false
            referencedRelation: "folders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "files_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      add_chat_members: {
        Args: { p_chat: string; p_members: string[] }
        Returns: undefined
      }
      assign_recording: {
        Args: { p_project_id: string; p_recording_id: string }
        Returns: string
      }
      can_delete_project: { Args: { p_project_id: string }; Returns: boolean }
      chat_list: {
        Args: Record<PropertyKey, never>
        Returns: {
          added_by: string
          id: string
          joined_at: string
          kind: string
          last_message_at: string
          members: number
          min_key_version: number
          muted: boolean
          other_user: string
          project_id: string
          title: string
          unread: number
        }[]
      }
      create_group_chat: {
        Args: { p_members: string[]; p_title: string }
        Returns: string
      }
      crm_dashboard: { Args: Record<PropertyKey, never>; Returns: Json }
      crm_import: { Args: { p_data: Json }; Returns: Json }
      crm_name_key: { Args: { p_name: string }; Returns: string }
      crm_project_customers: {
        Args: { p_project: string }
        Returns: {
          account_id: string
          active_deliveries: number
          name: string
          open_deals: number
          open_issues: number
          status: Database["public"]["Enums"]["crm_account_status"]
        }[]
      }
      crm_remind_me: { Args: Record<PropertyKey, never>; Returns: number }
      crm_report: {
        Args: {
          p_account?: string
          p_from?: string
          p_owner?: string
          p_to?: string
        }
        Returns: Json
      }
      crm_similar_accounts: {
        Args: { p_name: string }
        Returns: {
          archived: boolean
          id: string
          name: string
          status: Database["public"]["Enums"]["crm_account_status"]
        }[]
      }
      file_recording_note: { Args: { p_recording_id: string }; Returns: string }
      forget_connector_approvals: {
        Args: { p_client_ids: string[]; p_user_id: string }
        Returns: undefined
      }
      hit_rate_limit: {
        Args: { p_key: string; p_limit: number; p_window_seconds: number }
        Returns: boolean
      }
      keys_to_share: {
        Args: Record<PropertyKey, never>
        Returns: {
          conversation_id: string
          public_key: string
          recipient_key: number
          user_id: string
          version: number
        }[]
      }
      message_contacts: {
        Args: Record<PropertyKey, never>
        Returns: {
          full_name: string
          has_key: boolean
          id: string
          username: string
        }[]
      }
      open_project_chat: { Args: { p_project: string }; Returns: string }
      project_id_from_path: { Args: { p_name: string }; Returns: string }
      record_connector_approval: {
        Args: { p_client_id: string; p_user_id: string }
        Returns: undefined
      }
      remove_chat_member: {
        Args: { p_chat: string; p_user: string }
        Returns: undefined
      }
      rename_group_chat: {
        Args: { p_chat: string; p_title: string }
        Returns: undefined
      }
      search_everything: {
        Args: { p_limit?: number; p_query: string }
        Returns: {
          detail: string
          done: boolean
          folder_id: string
          id: string
          kind: string
          project_color: string
          project_id: string
          project_name: string
          rank: number
          snippet: string
          title: string
        }[]
      }
      start_direct_chat: { Args: { p_other: string }; Returns: string }
      unread_counts: {
        Args: Record<PropertyKey, never>
        Returns: {
          messages: number
          notifications: number
        }[]
      }
    }
    Enums: {
      app_role: "admin" | "member"
      crm_account_status:
        | "Prospect"
        | "Active Customer"
        | "Former Customer"
        | "Inactive"
      crm_activity_status: "Pending" | "Completed" | "Cancelled"
      crm_activity_type:
        | "Call"
        | "Meeting"
        | "Email"
        | "Follow-up"
        | "Task"
        | "Internal discussion"
        | "Other"
      crm_close_reason:
        | "Price"
        | "Timing"
        | "Competitor"
        | "No Budget"
        | "No Decision Maker"
        | "Scope Mismatch"
        | "Other"
      crm_delivery_stage:
        | "Onboarding"
        | "Execution"
        | "Review"
        | "Complete"
        | "Steady-State (Retainer)"
      crm_distributor: "Comstor" | "Exclusive Networks" | "N/A"
      crm_engagement:
        | "Core - Assess/Managed IT"
        | "Hardware-Bundled"
        | "Stretch - SOC/Protect"
        | "Software Solution"
        | "Public Sector RFP"
      crm_issue_source:
        | "Customer-Initiated"
        | "Delivery-Phase"
        | "Sales/Delivery Conflict"
        | "Hardware/Install"
      crm_issue_status: "Open" | "In Progress" | "Resolved"
      crm_period: "month" | "quarter" | "year"
      crm_qualification: "Not Qualified" | "Qualified" | "Stretch Lead"
      crm_severity: "Critical" | "High" | "Medium" | "Low"
      crm_source:
        | "Existing Base"
        | "Partner/Referral"
        | "Cold Outbound"
        | "RFP/Tender"
        | "Inbound/Web"
      crm_stage:
        | "Lead Sourced"
        | "Qualified"
        | "Discovery Call"
        | "Proposal Sent"
        | "Negotiation"
        | "Closed Won"
        | "Closed Lost"
      crm_vertical:
        | "Financial"
        | "Retail"
        | "Education"
        | "Manufacturing"
        | "General SME"
        | "Healthcare"
        | "Other"
      crm_wedge:
        | "Core - Assess/Managed IT"
        | "Hardware-Bundled"
        | "Stretch - SOC/Protect"
        | "Software Solution"
        | "Public Sector RFP"
      crm_yes_no: "Y" | "N" | "N/A"
      project_status: "active" | "on_hold" | "completed"
      task_priority: "low" | "medium" | "high"
      task_status: "open" | "in_progress" | "blocked" | "done"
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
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
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      app_role: ["admin", "member"],
      crm_account_status: [
        "Prospect",
        "Active Customer",
        "Former Customer",
        "Inactive",
      ],
      crm_activity_status: ["Pending", "Completed", "Cancelled"],
      crm_activity_type: [
        "Call",
        "Meeting",
        "Email",
        "Follow-up",
        "Task",
        "Internal discussion",
        "Other",
      ],
      crm_close_reason: [
        "Price",
        "Timing",
        "Competitor",
        "No Budget",
        "No Decision Maker",
        "Scope Mismatch",
        "Other",
      ],
      crm_delivery_stage: [
        "Onboarding",
        "Execution",
        "Review",
        "Complete",
        "Steady-State (Retainer)",
      ],
      crm_distributor: ["Comstor", "Exclusive Networks", "N/A"],
      crm_engagement: [
        "Core - Assess/Managed IT",
        "Hardware-Bundled",
        "Stretch - SOC/Protect",
        "Software Solution",
        "Public Sector RFP",
      ],
      crm_issue_source: [
        "Customer-Initiated",
        "Delivery-Phase",
        "Sales/Delivery Conflict",
        "Hardware/Install",
      ],
      crm_issue_status: ["Open", "In Progress", "Resolved"],
      crm_period: ["month", "quarter", "year"],
      crm_qualification: ["Not Qualified", "Qualified", "Stretch Lead"],
      crm_severity: ["Critical", "High", "Medium", "Low"],
      crm_source: [
        "Existing Base",
        "Partner/Referral",
        "Cold Outbound",
        "RFP/Tender",
        "Inbound/Web",
      ],
      crm_stage: [
        "Lead Sourced",
        "Qualified",
        "Discovery Call",
        "Proposal Sent",
        "Negotiation",
        "Closed Won",
        "Closed Lost",
      ],
      crm_vertical: [
        "Financial",
        "Retail",
        "Education",
        "Manufacturing",
        "General SME",
        "Healthcare",
        "Other",
      ],
      crm_wedge: [
        "Core - Assess/Managed IT",
        "Hardware-Bundled",
        "Stretch - SOC/Protect",
        "Software Solution",
        "Public Sector RFP",
      ],
      crm_yes_no: ["Y", "N", "N/A"],
      project_status: ["active", "on_hold", "completed"],
      task_priority: ["low", "medium", "high"],
      task_status: ["open", "in_progress", "blocked", "done"],
    },
  },
} as const
