// Database types for supabase-js.
// Hand-written to match supabase/migrations. Once a local stack is running, regenerate with:
//   npx supabase gen types typescript --local > src/lib/database.types.ts

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type MemberRole = "professor" | "student";
export type CitationStyleEnum = "apa" | "mla" | "chicago" | "harvard" | "ieee" | "vancouver";

export type Database = {
  public: {
    Tables: {
      users: {
        Row: { id: string; email: string | null; display_name: string; created_at: string };
        Insert: never;
        Update: { display_name?: string };
        Relationships: [];
      };
      projects: {
        Row: {
          id: string;
          title: string;
          description: string;
          deadline: string | null;
          citation_style: CitationStyleEnum;
          created_by: string;
          created_at: string;
          updated_at: string;
        };
        Insert: never;
        Update: {
          title?: string;
          description?: string;
          deadline?: string | null;
          citation_style?: CitationStyleEnum;
        };
        Relationships: [];
      };
      project_members: {
        Row: { project_id: string; user_id: string; role: MemberRole; joined_at: string };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "project_members_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "project_members_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      invites: {
        Row: {
          id: string;
          project_id: string;
          email: string;
          token_hash: string;
          created_by: string;
          created_at: string;
          expires_at: string;
          accepted_at: string | null;
          accepted_by: string | null;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      activity_log: {
        Row: {
          id: number;
          project_id: string;
          actor_id: string | null;
          event_type: string;
          entity_type: string;
          entity_id: string;
          payload: Json;
          created_at: string;
          prev_hash: string;
          hash: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
    };
    Views: { [_ in never]: never };
    Functions: {
      create_project: {
        Args: {
          p_title: string;
          p_description: string;
          p_deadline: string | null;
          p_citation_style: CitationStyleEnum;
        };
        Returns: string;
      };
      create_invite: {
        Args: { p_project_id: string; p_email: string };
        Returns: { invite_id: string; token: string; expires_at: string }[];
      };
      get_invite_preview: {
        Args: { p_token: string };
        Returns: {
          project_title: string;
          invited_by: string;
          email: string;
          expires_at: string;
          status: "valid" | "used" | "expired";
        }[];
      };
      accept_invite: { Args: { p_token: string }; Returns: string };
      verify_activity_chain: {
        Args: { p_project_id: string };
        Returns: { id: number; problem: string }[];
      };
    };
    Enums: { member_role: MemberRole; citation_style: CitationStyleEnum };
    CompositeTypes: { [_ in never]: never };
  };
};
