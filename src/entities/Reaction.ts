import { Column, Entity, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { Emoji } from './Emoji';
import { Note } from './Note';

@Entity({ name: 'reactions' })
export class Reaction {
  @PrimaryGeneratedColumn()
  id!: number;

  @ManyToOne(
    () => Note,
    (note) => note.reactions,
    {
      nullable: false,
      onDelete: 'CASCADE',
    },
  )
  note!: Note;

  @Column()
  noteId!: number;

  @ManyToOne(
    () => Emoji,
    (emoji) => emoji.reactions,
    {
      nullable: false,
      onDelete: 'CASCADE',
    },
  )
  emoji!: Emoji;

  @Column()
  emojiId!: number;

  @Column({ type: 'integer', default: 1 })
  count!: number;
}
