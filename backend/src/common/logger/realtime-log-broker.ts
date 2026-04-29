import { EventEmitter } from "node:events";

import type { DeploymentLogRecord } from "@deploy/shared";

export class RealtimeLogBroker {
  private readonly emitter = new EventEmitter();

  publish(log: DeploymentLogRecord) {
    this.emitter.emit(`deployment:${log.deploymentId}`, log);
  }

  subscribe(deploymentId: string, listener: (log: DeploymentLogRecord) => void) {
    const channel = `deployment:${deploymentId}`;
    this.emitter.on(channel, listener);
    return () => this.emitter.off(channel, listener);
  }
}
