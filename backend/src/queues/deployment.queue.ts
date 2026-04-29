import { Queue } from "bullmq";
import type { Pool } from "mysql2/promise";

import type { CommandHealth, DeploymentJobPayload, QueueDriver } from "@deploy/shared";

import { RealtimeLogBroker } from "../common/logger/realtime-log-broker";
import type { BackendEnv } from "../config/env";
import { runInlineDeploymentWorker } from "../workers/deployment.worker";

export class DeploymentQueue {
  readonly logBroker = new RealtimeLogBroker();
  private queue?: Queue<DeploymentJobPayload>;

  constructor(
    private readonly env: BackendEnv,
    private readonly pool: Pool
  ) {
    if (env.queueDriver === "redis") {
      this.queue = new Queue<DeploymentJobPayload>("deployment-jobs", {
        connection: {
          url: env.redisUrl
        }
      });
    }
  }

  get mode(): QueueDriver {
    return this.env.queueDriver;
  }

  async enqueue(job: DeploymentJobPayload) {
    if (this.queue) {
      await this.queue.add("deploy", job);
      return;
    }

    void runInlineDeploymentWorker(this.pool, this.logBroker, job.deploymentId);
  }

  async checkHealth(): Promise<CommandHealth> {
    if (!this.queue) {
      return {
        available: true,
        detail: "Inline queue runner is active for local development."
      };
    }

    try {
      await this.queue.getWaitingCount();
      return {
        available: true,
        detail: "BullMQ queue is connected to Redis."
      };
    } catch (error) {
      return {
        available: false,
        detail: error instanceof Error ? error.message : "Unable to reach Redis queue."
      };
    }
  }
}
