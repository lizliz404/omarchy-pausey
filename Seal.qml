import QtQuick
import qs.Commons

// A spotted seal slides on its belly. The foreflipper braces before the chin lands.
Item {
  id: seal
  property bool active: false
  property bool compact: false
  property bool enter: false
  property real stageWidth: 0
  property real travel: 1
  property real rest: 1
  readonly property bool moving: active && enter && !compact && !Style.reduceMotion
  onMovingChanged: {
    arrival.stop()
    travel = rest = moving ? 0 : 1
    if (moving) arrival.start()
  }
  ParallelAnimation {
    id: arrival
    NumberAnimation { target: seal; property: "travel"; to: 1; duration: 1120; easing.type: Easing.OutCubic }
    SequentialAnimation {
      PauseAnimation { duration: 720 }
      NumberAnimation { target: seal; property: "rest"; to: 1; duration: 640; easing.type: Easing.InOutSine }
    }
  }
  Canvas {
    id: art
    visible: seal.active
    width: Math.min(parent.width, parent.height * 2.9)
    height: seal.compact ? Math.min(parent.height, width) : width / 2.9
    x: (parent.width - width) / 2 + (1 - seal.travel) * (seal.stageWidth + width) / 2
    y: (parent.height - height) / 2
    // Once asleep the canvas stays cached. No ongoing timer or idle repaints.
    property real settle: seal.rest
    property int strokeFrame: Math.floor(seal.travel * 24)
    onSettleChanged: requestPaint()
    onStrokeFrameChanged: requestPaint()
    onVisibleChanged: if (visible) requestPaint()
    onWidthChanged: requestPaint()
    onHeightChanged: requestPaint()
    onPaint: {
      var c = getContext('2d')
      c.reset()
      var ink = '#203544', coat = '#c0d8d9', snow = '#fff4dc', slate = '#668c98'
      var r = settle, paddle = Math.sin(strokeFrame * Math.PI / 8) * (1-r)
      var scale = seal.compact ? width / 212 : width / 580
      c.scale(scale, scale)
      if (seal.compact) c.translate(-6, 10)
      c.lineCap = 'round'
      c.lineJoin = 'round'
      function path(fill, line, weight) {
        if (fill) { c.fillStyle = fill; c.fill() }
        if (line) { c.lineWidth = weight; c.strokeStyle = line; c.stroke() }
      }
      function oval(x,y,w,h,fill) {
        c.beginPath(); c.ellipse(x-w,y-h,2*w,2*h); path(fill)
      }
      function curve(x,y,u,v,a,b,line,w) {
        c.beginPath(); c.moveTo(x,y); c.quadraticCurveTo(u,v,a,b); path('',line,w)
      }
      if (!seal.compact) {
        oval(277,178,258,15,'#20354455')
        // Paired hind flippers, with a short follow-through as the body stops.
        c.save(); c.translate(470,126); c.rotate(-0.32 + 0.45*r + 0.12*paddle)
        c.beginPath(); c.moveTo(-8,4); c.bezierCurveTo(24,-15,55,-77,78,-62)
        c.bezierCurveTo(90,-52,72,-23,59,-13); c.bezierCurveTo(126,-35,114,14,70,19)
        c.quadraticCurveTo(29,25,-8,23); c.closePath(); path(slate,ink,4)
        curve(44,0,62,-11,74,-16,ink,3); c.restore()
        c.beginPath(); c.moveTo(112,110)
        c.bezierCurveTo(151,25,265,8,363,64); c.bezierCurveTo(414,93,432,118,496,121)
        c.bezierCurveTo(518,128,507,153,468,157); c.bezierCurveTo(350,176,212,191,110,162)
        c.closePath(); path(coat,ink,4)
        c.save(); c.clip()
        c.beginPath(); c.moveTo(117,95); c.bezierCurveTo(233,147,278,112,362,136)
        c.quadraticCurveTo(418,151,513,134); c.lineTo(495,193); c.lineTo(90,199); c.closePath(); path(snow)
        var spots = [[192,53,16,10],[224,78,10,7],[240,39,22,12],[278,58,9,6],[304,48,16,14],[330,85,20,11],[365,96,7,5],[392,93,17,11],[414,119,10,5],[268,91,6,4]]
        for (var i=0; i<spots.length; i++) { var s=spots[i]; oval(s[0],s[1],s[2],s[3],slate) }
        c.restore()
        c.save(); c.translate(221,122); c.rotate(0.34*(1-r)+0.14*paddle)
        c.beginPath(); c.moveTo(-20,-7); c.bezierCurveTo(-50,5,-92,46,-77,57)
        c.bezierCurveTo(-61,71,13,46,32,7); path(slate,ink,4)
        curve(-68,49,-51,42,-43,32,ink,2.6); curve(-54,56,-37,48,-30,39,ink,2.6); c.restore()
      }
      c.translate(108,84+29*r); c.rotate(-0.16*(1-r))
      c.beginPath(); c.moveTo(-87,8); c.bezierCurveTo(-84,-81,34,-91,71,-34)
      c.bezierCurveTo(122,45,63,69,9,68); c.bezierCurveTo(-60,71,-100,56,-87,8)
      c.closePath(); path(coat,ink,seal.compact ? 7 : 4)
      oval(17,-42,13,8,slate); oval(37,-32,7,5,slate)
      oval(-13,32,66,34,snow)
      for (var j=0;j<2;j++) {
        var x = j ? 29 : -57
        if (r < 0.65) { oval(x,5,8,10,ink); oval(x-2,2,2.5,2.5,snow) }
        else curve(x-11,4,x,16,x+11,3,ink,seal.compact ? 7 : 4.5)
        for (var k=0;k<3;k++) {
          var dir = j ? 1 : -1
          curve(-13+dir*36,30+k*6,-13+dir*62,23+k*9,-13+dir*86,19+k*13,ink,2)
        }
      }
      c.beginPath(); c.moveTo(-26,21); c.bezierCurveTo(-28,13,1,13,0,21)
      c.quadraticCurveTo(-13,41,-26,21); path(ink)
      curve(-13,28,-15,43,-30,37,ink,3); curve(-13,28,-10,43,4,37,ink,3)
    }
  }
}
