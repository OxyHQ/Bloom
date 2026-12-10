export const jobs = {
  async publish(id: string): Promise<string> {
    return id;
  },
  async pause(id: string): Promise<string> {
    return id;
  },
  async create(payload: { id: string; publish: boolean }): Promise<{ job: string }> {
    return { job: payload.id };
  },
};

