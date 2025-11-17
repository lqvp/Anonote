import { Column, Entity, OneToMany, PrimaryGeneratedColumn } from 'typeorm';
import { Reaction } from './Reaction';

@Entity({ name: 'emojis' })
export class Emoji {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'varchar', length: 50 })
  name!: string;

  @Column({ type: 'varchar', length: 200 })
  imageUrl!: string;

  @OneToMany(
    () => Reaction,
    (reaction) => reaction.emoji,
  )
  reactions!: Reaction[];
}
