export class ProxyService {
  async configure(domain: string) {
    return {
      ok: true,
      domain
    };
  }
}
