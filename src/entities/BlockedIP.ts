import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity({ name: 'blocked_ips' })
export class BlockedIP {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'varchar', length: 45, unique: true })
  ip!: string;
}
