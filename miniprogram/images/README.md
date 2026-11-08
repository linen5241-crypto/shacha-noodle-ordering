# 菜品与营销图片说明

## 重要：这些不是本店实拍

`dishes/` 与 `banners/` 下全部图片都是**占位示意图（stand-in）**，从公开的食物图库抓取，
用来让界面在拿到真实照片前不出现空白占位。**不能当作产品实拍对外宣传。**

## 来源

| 目录 | 来源 |
|---|---|
| `dishes/*.jpg` | [TheMealDB](https://www.themealdb.com/) 与 [TheCocktailDB](https://www.thecocktaildb.com/) 的公开图片 |
| `banners/*.jpg` | TheMealDB 公开图片 |

两个站点面向开发者/教学用途提供素材。**若要商用上线，请替换为自有版权照片**，
或自行确认所用图片来源的授权条款。

## 规格

- 菜品图：400×400 JPEG，居中裁切，质量 82（约 20–50 KB/张）
- 营销图：750×360 JPEG，居中裁切，质量 82（约 40–70 KB/张）
- 合计约 470 KB。微信小程序主包上限 2 MB，注意别无限加图。
- 超过 2 MB 时应改用分包或把图片放 CDN（改 `dishes.image` 为完整 URL 即可）。

## 怎么替换成真实照片

1. 准备照片，按上面的尺寸裁好（或任意尺寸，让我重新跑裁切脚本）。
2. 覆盖同名文件，或者改用别的文件名并更新数据库：
   ```sql
   UPDATE dishes SET image = '/images/dishes/你的文件名.jpg' WHERE name = '经典沙茶面';
   ```
3. 营销图同理，改 `miniprogram/pages/home/index.js` 里的 `banners` 数组。

重新批量抓取/裁切：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File automation\fetch-images.ps1
```

脚本用 `System.Drawing` 下载并居中裁切成目标尺寸，不依赖 ImageMagick / ffmpeg。

## 当前映射

| 菜品 | 图片 | 实际拍的是什么 |
|---|---|---|
| 经典沙茶面 | `dishes/noodle-classic.jpg` | 泰式咖喱面汤 |
| 海鲜沙茶面 | `dishes/noodle-seafood.jpg` | 叻沙（Laksa） |
| 牛肉沙茶面 | `dishes/noodle-beef.jpg` | 越南牛肉粉 |
| 加蛋 | `dishes/egg.jpg` | Egg Foo Young（煎蛋饼） |
| 加肉 | `dishes/meat.jpg` | 牛肉捞面 |
| 加海鲜 | `dishes/seafood.jpg` | 宫保虾 |
| 古茗奶茶 | `dishes/milk-tea.jpg` | 泰式奶茶 |
| 柠檬水 | `dishes/lemonade.jpg` | 柠檬水 |
