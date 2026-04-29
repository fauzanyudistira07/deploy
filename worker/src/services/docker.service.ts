import { ShellService } from "./shell.service";

export class DockerService {
  constructor(private readonly shell = new ShellService()) {}

  build(composeFile: string) {
    return this.shell.run("docker", ["compose", "-f", composeFile, "up", "-d", "--build"]);
  }
}
