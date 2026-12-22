import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { supabase } from '../supabase';

function getR2Client() {
  const accountId = process.env.R2_ACCOUNT_ID;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;

  if (!accountId || !accessKeyId || !secretAccessKey) {
    return null;
  }

  return new S3Client({
    region: 'auto',
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId,
      secretAccessKey
    }
  });
}

export const storageService = {
  /**
   * Uploads a file directly using S3/R2 client on Node.js server environment,
   * falling back to Supabase storage if R2 is not configured.
   */
  async uploadFileDirect(file: File | Blob, path: string, bucket: string = 'media'): Promise<string | null> {
    const result = await this.uploadFileWithDetails(file, path, bucket);
    return result.url;
  },

  async uploadFileWithDetails(
    file: File | Blob,
    path: string,
    bucket: string = 'media'
  ): Promise<{ url: string | null; error?: string; provider?: 'r2' | 'supabase' }> {
    const errors: string[] = [];
    try {
      const safePath = path.replace(/[^a-zA-Z0-9_.-]/g, '_');
      const fileName = `${Date.now()}_${safePath}`;
      const r2 = getR2Client();
      const r2PublicDomain = process.env.R2_PUBLIC_DOMAIN || process.env.NEXT_PUBLIC_R2_PUBLIC_DOMAIN;

      const isServer = typeof window === 'undefined';
      // Infer MIME type from file extension if browser left file.type empty
      let contentType = file.type || '';
      if (!contentType || contentType === 'application/octet-stream') {
        const lower = path.toLowerCase();
        if (lower.endsWith('.png')) contentType = 'image/png';
        else if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) contentType = 'image/jpeg';
        else if (lower.endsWith('.webp')) contentType = 'image/webp';
        else if (lower.endsWith('.gif')) contentType = 'image/gif';
        else if (lower.endsWith('.heic')) contentType = 'image/heic';
        else if (lower.endsWith('.mp4')) contentType = 'video/mp4';
        else if (lower.endsWith('.webm')) contentType = 'video/webm';
        else if (lower.endsWith('.mp3')) contentType = 'audio/mpeg';
        else if (lower.endsWith('.wav')) contentType = 'audio/wav';
        else contentType = 'application/octet-stream';
      }
      const buffer = isServer ? Buffer.from(await file.arrayBuffer()) : null;

      // 1. Try Cloudflare R2 Upload if configured
      if (r2 && r2PublicDomain) {
        try {
          const bucketName = process.env.R2_BUCKET_NAME || 'virale';
          const body = buffer ?? Buffer.from(await file.arrayBuffer());

          await r2.send(new PutObjectCommand({
            Bucket: bucketName,
            Key: fileName,
            Body: body,
            ContentType: contentType
          }));

          const cleanDomain = r2PublicDomain.replace(/\/$/, '');
          const fileUrl = `${cleanDomain}/${fileName}`;
          console.log(`[Storage] Uploaded successfully to Cloudflare R2: ${fileUrl}`);
          return { url: fileUrl, provider: 'r2' };
        } catch (r2Err: any) {
          const msg = r2Err?.message || String(r2Err);
          console.warn('[Storage] Cloudflare R2 upload failed, falling back to Supabase Storage:', msg);
          errors.push(`R2: ${msg}`);
        }
      }

      // 2. Fallback to Supabase Storage (use admin client on server to bypass RLS)
      const client = isServer ? (await import('../supabase')).supabaseAdmin : supabase;
      const { data, error } = await client.storage
        .from(bucket)
        .upload(fileName, buffer ?? file, {
          cacheControl: '3600',
          upsert: false,
          contentType
        });

      if (error) {
        console.error('[Storage] Supabase Upload error details:', {
          message: error.message,
          statusCode: (error as any).statusCode,
          error: (error as any).error
        });
        errors.push(`Supabase(${bucket}): ${error.message}`);
        return { url: null, error: errors.join(' | ') };
      }

      const { data: { publicUrl } } = client.storage
        .from(bucket)
        .getPublicUrl(data.path);

      return { url: publicUrl, provider: 'supabase' };
    } catch (err: any) {
      const msg = err?.message || String(err);
      console.error('[Storage] Unexpected error during file upload:', msg);
      errors.push(msg);
      return { url: null, error: errors.join(' | ') };
    }
  },

  /**
   * Main entry point for uploading files.
   * If called from the browser, routes request to /api/storage/upload API route.
   * If called on the server, executes direct upload.
   */
  async uploadFile(file: File | Blob, path: string, bucket: string = 'media'): Promise<string | null> {
    if (typeof window !== 'undefined') {
      try {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('path', path);
        formData.append('bucket', bucket);

        const res = await fetch('/api/storage/upload', {
          method: 'POST',
          body: formData
        });

        if (res.ok) {
          const data = await res.json();
          if (data.url) return data.url;
        }
      } catch (clientErr) {
        console.warn('[Storage] Client API upload failed, attempting fallback...', clientErr);
      }
    }

    return this.uploadFileDirect(file, path, bucket);
  },

  /**
   * If a URL points to Supabase Storage, converts it to a Signed URL valid for 60 minutes.
   * If it's a Cloudflare R2 or external URL, returns the original public URL directly.
   */
  async getSignedUrlIfNeeded(url: string): Promise<string> {
    if (!url) return url;
    
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
    if (!supabaseUrl || !url.startsWith(supabaseUrl)) {
      return url; // R2 or external URL, no signed URL needed!
    }

    try {
      const urlObj = new URL(url);
      const pathname = urlObj.pathname;
      const parts = pathname.split('/');
      
      const objectIdx = parts.indexOf('object');
      if (objectIdx === -1 || parts.length <= objectIdx + 3) {
        return url;
      }
      
      const bucket = parts[objectIdx + 2];
      const path = parts.slice(objectIdx + 3).join('/');
      
      const { supabaseAdmin } = await import('../supabase');
      const { data, error } = await supabaseAdmin.storage
        .from(bucket)
        .createSignedUrl(path, 3600);
        
      if (error || !data?.signedUrl) {
        console.error('[Storage] Error generating signed URL:', error);
        return url;
      }
      
      return data.signedUrl;
    } catch (err) {
      console.error('[Storage] Failed to sign URL:', err);
      return url;
    }
  },

  /**
   * Deletes all files in Supabase Storage associated with a specific project.
   */
  async deleteProjectFiles(projectId: string): Promise<{ success: boolean; deletedCount: number; error?: any }> {
    try {
      const { supabaseAdmin } = await import('../supabase');
      const folderPath = `user_recordings/${projectId}`;

      const { data: files, error: listError } = await supabaseAdmin.storage
        .from('media')
        .list(folderPath);

      if (listError) {
        console.error(`[Storage] Failed to list files in folder ${folderPath}:`, listError);
        return { success: false, deletedCount: 0, error: listError };
      }

      if (!files || files.length === 0) {
        return { success: true, deletedCount: 0 };
      }

      const pathsToDelete = files.map((file: any) => `${folderPath}/${file.name}`);

      const { data: deleted, error: deleteError } = await supabaseAdmin.storage
        .from('media')
        .remove(pathsToDelete);

      if (deleteError) {
        console.error(`[Storage] Failed to delete files for project ${projectId}:`, deleteError);
        return { success: false, deletedCount: 0, error: deleteError };
      }

      return { success: true, deletedCount: deleted?.length || 0 };
    } catch (err) {
      console.error('[Storage] Unexpected error during project file cleanup:', err);
      return { success: false, deletedCount: 0, error: err };
    }
  }
};
