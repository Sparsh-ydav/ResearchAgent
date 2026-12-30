// Database types for supabase-js.
// Hand-written to match supabase/migrations. Regenerate from the linked project with:
//   npx supabase gen types typescript --remote > src/lib/database.types.ts

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type MemberRole = "professor" | "student";
export type CitationStyleEnum = "apa" | "mla" | "chicago" | "harvard" | "ieee" | "vancouver";

export type SectionStatus = "not_started" | "drafting" | "ready_for_review" | "approved";
export type SourceKind = "pdf" | "doi" | "url";
export type SourceStatus = "pending" | "approved" | "questioned";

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
      sections: {
        Row: {
          id: string;
          project_id: string;
          title: string;
          position: number;
          status: SectionStatus;
          content: Json;
          version: number;
          steps_hash: string;
          word_count: number;
          last_edited_at: string | null;
          last_edited_by: string | null;
          created_by: string | null;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      section_steps: {
        Row: {
          id: number;
          section_id: string;
          project_id: string;
          version: number;
          step: Json;
          client_id: string;
          author_id: string;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      sources: {
        Row: {
          id: string;
          project_id: string;
          kind: SourceKind;
          title: string;
          authors: string;
          year: number | null;
          link: string | null;
          file_path: string | null;
          uploaded_by: string;
          created_at: string;
          status: SourceStatus;
          review_note: string;
          reviewed_by: string | null;
          reviewed_at: string | null;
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
      add_section: { Args: { p_project_id: string; p_title: string }; Returns: string };
      move_section: { Args: { p_section_id: string; p_position: number }; Returns: undefined };
      save_section_steps: {
        Args: { p_section_id: string; p_base_version: number; p_client_id: string; p_steps: Json; p_content: Json };
        Returns: { status: "saved" | "conflict"; version: number };
      };
      set_section_status: {
        Args: { p_section_id: string; p_status: SectionStatus; p_version: number };
        Returns: undefined;
      };
      add_source: {
        Args: {
          p_project_id: string;
          p_kind: SourceKind;
          p_title: string;
          p_authors: string;
          p_year: number | null;
          p_link: string | null;
          p_file_path: string | null;
        };
        Returns: string;
      };
      review_source: { Args: { p_source_id: string; p_status: SourceStatus; p_note: string }; Returns: undefined };
    };
    Enums: { member_role: MemberRole; citation_style: CitationStyleEnum;
      section_status: SectionStatus;
      source_kind: SourceKind;
      source_status: SourceStatus;
    };
    CompositeTypes: { [_ in never]: never };
  };
};
