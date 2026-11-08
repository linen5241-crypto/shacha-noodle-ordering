Component({
  properties: {
    dish: { type: Object, value: {} }
  },
  methods: {
    onAdd() {
      this.triggerEvent('add', { dish: this.data.dish });
    }
  }
});
