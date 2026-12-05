import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { User } from '../entities/user.entity';

@Injectable()
export class UsersRepository {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
  ) {}

  private repo(manager?: EntityManager): Repository<User> {
    return manager ? manager.getRepository(User) : this.users;
  }

  findById(id: string, manager?: EntityManager): Promise<User | null> {
    return this.repo(manager).findOneBy({ id });
  }

  findByEmail(email: string, manager?: EntityManager): Promise<User | null> {
    return this.repo(manager).findOneBy({ email });
  }

  create(
    data: Pick<User, 'email' | 'passwordHash' | 'displayName'>,
    manager?: EntityManager,
  ): Promise<User> {
    const repo = this.repo(manager);
    return repo.save(repo.create({ ...data, emailVerifiedAt: null }));
  }

  async update(
    id: string,
    data: Partial<
      Pick<User, 'passwordHash' | 'displayName' | 'emailVerifiedAt'>
    >,
    manager?: EntityManager,
  ): Promise<void> {
    await this.repo(manager).update({ id }, data);
  }
}
