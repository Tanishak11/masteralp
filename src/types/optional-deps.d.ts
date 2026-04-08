// Ambient declarations for optional runtime dependencies.
// These packages are dynamically imported only when configured
// (STORAGE_PROVIDER=gcs, EMAIL_PROVIDER=sendgrid/resend).
// Install the actual package in production when enabling that feature.

declare module "@sendgrid/mail" {
  interface SendGridMessage {
    to: string;
    from: string;
    subject: string;
    html: string;
    text?: string;
  }
  interface SendGridResponse {
    statusCode: number;
    headers: Record<string, string>;
  }
  const sgMail: {
    setApiKey(key: string): void;
    send(msg: SendGridMessage): Promise<[SendGridResponse]>;
  };
  export default sgMail;
}

declare module "resend" {
  interface ResendEmailParams {
    from: string;
    to: string;
    subject: string;
    html: string;
    text?: string;
  }
  interface ResendEmailResult {
    data: { id: string } | null;
    error: { message: string } | null;
  }
  export class Resend {
    constructor(apiKey: string);
    emails: {
      send(params: ResendEmailParams): Promise<ResendEmailResult>;
    };
  }
}

declare module "@google-cloud/pubsub" {
  interface BatchingOptions {
    maxMessages?: number;
    maxMilliseconds?: number;
  }
  interface TopicOptions {
    batching?: BatchingOptions;
  }
  interface PublishMessage {
    data: Buffer;
    attributes?: Record<string, string>;
  }
  interface Topic {
    publishMessage(message: PublishMessage): Promise<string>;
  }
  export class PubSub {
    constructor(options?: { projectId?: string });
    topic(name: string, options?: TopicOptions): Topic;
  }
}

declare module "@google-cloud/storage" {
  interface StorageOptions {
    projectId?: string;
  }
  interface BucketFile {
    save(data: Buffer, options?: Record<string, unknown>): Promise<void>;
    download(): Promise<[Buffer]>;
    delete(options?: Record<string, unknown>): Promise<unknown>;
    getSignedUrl(options: Record<string, unknown>): Promise<[string]>;
  }
  interface Bucket {
    file(name: string): BucketFile;
  }
  export class Storage {
    constructor(options?: StorageOptions);
    bucket(name: string): Bucket;
  }
}
