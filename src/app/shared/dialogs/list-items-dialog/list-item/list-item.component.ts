import { Component, computed, input, output } from '@angular/core';
import { MatCheckboxChange, MatCheckboxModule } from '@angular/material/checkbox';
import { Show } from '@type/trakt/show';
import { ListItem } from '@type/TraktList';
import { isInList } from '@shared/dialogs/list-items-dialog/is-in-list';

@Component({
  selector: 't-list-item',
  imports: [MatCheckboxModule],
  templateUrl: './list-item.component.html',
  styleUrl: './list-item.component.scss',
})
export class ListItemComponent {
  show = input.required<Show>();
  listItems = input.required<ListItem[]>();

  listItemChange = output<MatCheckboxChange>();

  isInList = computed(() => isInList(this.listItems(), this.show().ids.trakt));
}
