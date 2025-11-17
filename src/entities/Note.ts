import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  RelationId,
} from 'typeorm';
import { Reaction } from './Reaction';
import { User } from './User';

@Entity({ name: 'notes' })
export class Note {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'varchar', length: 200, nullable: true })
  post!: string | null;

  @Column({ type: 'varchar', length: 45, nullable: true })
  ip!: string | null;

  @ManyToOne(
    () => User,
    (user) => user.notes,
    {
      nullable: true,
      onDelete: 'SET NULL',
    },
  )
  @JoinColumn({ name: 'user_id' })
  user!: User | null;

  @RelationId((note: Note) => note.user)
  userId!: number | null;

  @CreateDateColumn({ type: 'datetime' })
  createdAt!: Date;

  @ManyToOne(
    () => Note,
    (note) => note.replies,
    {
      nullable: true,
      onDelete: 'SET NULL',
    },
  )
  @JoinColumn({ name: 'reply_to_id' })
  replyTo!: Note | null;

  @RelationId((note: Note) => note.replyTo)
  replyToId!: number | null;

  @OneToMany(
    () => Note,
    (note) => note.replyTo,
  )
  replies!: Note[];

  @ManyToOne(
    () => Note,
    (note) => note.renotes,
    {
      nullable: true,
      onDelete: 'SET NULL',
    },
  )
  @JoinColumn({ name: 'renote_from_id' })
  renoteFrom!: Note | null;

  @RelationId((note: Note) => note.renoteFrom)
  renoteFromId!: number | null;

  @OneToMany(
    () => Note,
    (note) => note.renoteFrom,
  )
  renotes!: Note[];

  @OneToMany(
    () => Reaction,
    (reaction) => reaction.note,
  )
  reactions!: Reaction[];
}
