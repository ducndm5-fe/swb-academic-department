/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { createClient, SupabaseClient } from '@supabase/supabase-js';

export const SUPABASE_URL: string =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SUPABASE_URL as string) ||
  (typeof process !== 'undefined' && process.env?.VITE_SUPABASE_URL) ||
  'https://dnyedtobclexcxrzubqv.supabase.co';

export const DEFAULT_ANON_KEY: string =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SUPABASE_ANON_KEY as string) ||
  (typeof process !== 'undefined' && process.env?.VITE_SUPABASE_ANON_KEY) ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImRueWVkdG9iY2xleGN4cnp1YnF2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTM1MDMzNzcsImV4cCI6MjEwOTA3OTM3N30.Vv8hDIurXXeUK934fvy75jGtfKIuzcxqyzv1XHpQwhI';

/**
 * Checks if Supabase credentials are configured and valid
 */
export function isSupabaseConfigured(): boolean {
  const url = SUPABASE_URL;
  const key = DEFAULT_ANON_KEY;
  return Boolean(
    url &&
    url.startsWith('https://') &&
    !url.includes('placeholder') &&
    key &&
    key.length > 20
  );
}

export interface Post {
  id: string;
  title: string;
  slug?: string;
  section?: string;
  category_id?: string;
  featured_image?: string;
  summary?: string;
  body?: string;
  status: string;
  author?: string;
  view_count?: number;
  created_at: string;
  updated_at?: string;
  is_raw_html?: boolean;
  key_highlights?: string;
  quick_overview?: string;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  section?: string;
  description?: string;
  color?: string;
  created_at?: string;
}

export function getSupabaseClient(customKey?: string): SupabaseClient {
  const customStored = typeof window !== 'undefined' && typeof localStorage !== 'undefined' ? localStorage.getItem('custom_supabase_key') : null;
  const key = customKey || customStored || DEFAULT_ANON_KEY;
  return createClient(SUPABASE_URL, key, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
    },
  });
}

export const supabase: SupabaseClient = getSupabaseClient();
