# Sine Grand

兩台 88 鍵的平台鋼琴，**裡面沒有任何錄音**。每個音都是當場用幾百條會自己收掉的 sine 波，加一點雜音算出來的。兩台琴連效果一起，是一個 <!--page-->6.6 MB<!--/page--> 左右的網頁檔。另外也有 Windows 的 VST3 外掛（[plugin/](plugin/README.md)，說明是英文）。

[English](README.md)

[![Sine Grand 的影片，1 分 50 秒，在 YouTube 上](docs/video.jpg)](https://www.youtube.com/watch?v=af-yaaZHm4U)

![正在彈一個和弦](docs/screenshot.zh-TW.png)

## 怎麼彈

**在瀏覽器彈：** 打開 **[sinegrand.github.io](https://sinegrand.github.io/)** 就能彈。想留一份，到[下載頁](../../releases)抓 `sine-grand.html`，用 Chrome、Edge 或 Brave 打開。不用安裝，不用網路。

**在 Cubase 這類 DAW 裡彈（Windows，VST®3）：** 到同一頁抓 `windows-vst3` 那個 zip，把裡面的 `SineGrand.vst3` 資料夾放進 `C:\Program Files\Common Files\VST3`，再打開 DAW。

<picture><source media="(prefers-color-scheme: dark)" srcset="site/img/vst-compatible-negative.svg"><img src="site/img/vst-compatible.svg" width="116" height="108" alt="VST Compatible. VST is a registered trademark of Steinberg Media Technologies GmbH."></picture>

名字下面有兩台小鋼琴，按了就換：打開先是 **Concert D**，另一台是 **Salamander**，兩台長得不一樣。瀏覽器版的彈法：

- **MIDI 鍵盤：** 按踏板旁邊那個圓形的 MIDI 接頭圖示，力度和延音踏板都有。踏板反了（沒踩卻一直延音）就按踏板旁邊的上下箭頭。
- **電腦鍵盤：** 從 `Z` 和 `Q` 開始各一個八度多。方向鍵換八度、改力度，空白鍵是踏板。
- **滑鼠、手指：** 點越靠近琴鍵下緣越大聲。

## 音色和設定

前頁只有音量、Tone、Reverb，和 18 個照曲風分的音色：古典、流行、爵士、電影、Lo-fi、氛圍、搖滾、舞曲、復古。下面那個指針錶是輸出音量，左右取大聲的那邊。按右下角的推桿圖示到第二頁，有三張可以直接拖的圖：

- **Velocity 力度：** 你彈多重，當成多重。
- **Reverb：** 量、多晚出來（Pre-delay）、多長、高音多快收掉（虛線）。有六種空間。
- **Compressor：** Threshold 和 Ratio，圖上會即時看到現在多大聲、壓掉幾 dB。Attack、Release、Make-up、Mix 用旋鈕。

**麥克風遠近：** 進階選項裡有台立體的小鋼琴，直接拖麥克風。從貼近琴弦，到打開的琴蓋前面、離弦 1.5 公尺。只有 Concert D 錄了兩對麥克風，Salamander 的麥克風是固定的，不能拖，圖上會寫。鋼琴還是可以轉。遠的那邊不是觀眾席，想要那種遠，用 Reverb。

其他旋鈕：強弱範圍、軟硬、琴槌聲、放鍵長短、踏板共鳴、低中高 EQ、左右寬度、Warmth、Chorus、Lo-fi、標準音高、移調、同音弦走音。

![第二頁](docs/settings.zh-TW.png)

介面有十種語言，預設英文，按右下角的地球就能換。

## 聲音從哪裡來

量了兩套錄音，錄音本身都沒有放進來。

**Concert D** 量自普林斯頓大學的 **bitKlavier Grand Sample Library**，[Piano Bar](https://doi.org/10.34770/r75s-9j74) 和 [Stage Lid ORTF](https://doi.org/10.34770/csaa-6a71) 兩組麥克風，作者 **Matthew Wang、Andrés Villalta、Jeffrey Gordon、Katie Chou、Christien Ayers、Daniel Trueman**，錄的是一台 Steinway D 平台鋼琴，用 **[CC BY 4.0](licences/CC-BY-4.0.txt)** 授權公開。

**Salamander** 量自 **[Salamander Grand Piano V3](https://archive.org/details/SalamanderGrandPianoV3)，作者 Alexander Holm**，錄的是一台 Yamaha C5 平台鋼琴，用 **[CC BY 3.0](licences/CC-BY-3.0.txt)** 授權公開。

兩種授權都准許使用、修改、商用，條件是標出作者。我們改了什麼：把 30 個鍵、各八種力度分析成數字，每個鍵重新調音，再把兩台琴的音量調到一樣。這些作者和鋼琴廠牌都跟這個作品沒有關係，也沒有幫它背書。樂器裡面按右下角的 © 也看得到同一段說明。授權是在哪裡、哪一天查的，寫在 [THIRD_PARTY.md](THIRD_PARTY.md)。

## 怎麼做到的

1. 每台琴拿錄音裡的 30 個鍵（每三個半音一個，各八種力度）拆成數字：每一條泛音的音高、大小、相位、掉多快，還有同一個音的幾根弦互相打架的樣子。琴槌敲下去那一聲變成約一百條很短的 sine 波，剩下的變成十段頻率的雜音。
2. 這些數字放在 `data/` 的三個檔，一共 <!--data-->4.8 MB<!--/data-->：Salamander 一個，Concert D 兩個（近的和遠的麥克風）。裡面沒有聲音檔。麥克風調在中間的時候，先把大小混好才發聲，不會多用 sine 波。
3. 按下琴鍵時，用最接近的兩種力度混出這一下；沒量過的鍵，用左右兩個量過的鍵混。發聲的時候只是把 sine 波一直加起來。
4. 放開琴鍵，高的泛音收得比低的快，跟真的制音器一樣。最高 19 個鍵沒有制音器，也跟真的一樣。

畫面上的弦畫的是聲音，不是機械。按下去的弦照它自己的泛音晃動，別的弦亮起來，是因為那顆音裡面有那個音高，所以看得出一個音是由哪些音疊成的。第二頁有滑桿，可以調亮、調暗，或是只亮你彈的弦。真鋼琴沒踩踏板的時候，制音器會壓住大部分的弦，那些弦不會動。琴槌敲下去那一聲沒有畫進來：裡面有低的音高，彈高音的時候低音弦跟著亮，看起來就不對。

## 吃多少 CPU

都是**一顆**核心的百分比，在 2017 年的桌上型處理器（Intel i7-8700）上量的，48 kHz、buffer 256，三種都沒有斷音。

| | 一顆核心 |
| --- | --- |
| 雙手彈，踩踏板 | 3% |
| 十隻手指彈大和弦，踏板不放 | 10% |
| 亂敲，80 個音同時響 | 26% |

畫面上的琴弦交給顯示卡畫，另外算：視窗開著的時候，大約再用三分之一顆核心，沒聲音時幾乎是 0。第二頁那個琴弦圖示可以改成省電腦或不動，外掛視窗關掉就完全不用。瀏覽器版算聲音，大約是外掛的三倍。

## 還沒做到的

- 只有踩著踏板的時候，別的弦才會跟著響。這是簡化過的算法，也沒有半踏板。
- 沒有放開琴鍵、踩放踏板的機械聲。
- C5 以上沒有中間那幾個八度那麼像。
- 量了八種力度，中間的用算的。「每下變化」會讓連續彈的音有一點不同，但不是另外錄的好幾次。

## 自己組

```
python tools/build.py
```

會做出 `dist/sine-grand.html`。要 Python 3.9 以上，不用裝別的套件。

## 授權

程式：[MIT](LICENSE)。數字量自 **bitKlavier Grand Sample Library，作者 Matthew Wang、Andrés Villalta、Jeffrey Gordon、Katie Chou、Christien Ayers、Daniel Trueman（CC BY 4.0）**，和 **Salamander Grand Piano V3，作者 Alexander Holm（CC BY 3.0）**。細節在 [THIRD_PARTY.md](THIRD_PARTY.md)。

VST is a registered trademark of Steinberg Media Technologies GmbH.
