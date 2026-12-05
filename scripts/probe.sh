#!/bin/bash
NOW=$(date +%s); FROM=$((NOW-86400*400))
echo "=== VPS full"; curl -sS -m 20 "https://bgapidatafeed.vps.com.vn/getliststockdata/FPT" ; echo
echo "=== dchart FPT last 3 + count"; curl -sS -m 20 "https://dchart-api.vndirect.com.vn/dchart/history?resolution=D&symbol=FPT&from=$FROM&to=$NOW" | python3 -c "import json,sys;d=json.load(sys.stdin);print(d.keys(),len(d['t']));[print(k,d[k][-3:]) for k in d if isinstance(d[k],list)]"
echo "=== dchart VN30"; curl -sS -m 20 "https://dchart-api.vndirect.com.vn/dchart/history?resolution=D&symbol=VN30&from=$((NOW-86400*10))&to=$NOW" | head -c 400; echo
echo "=== dchart VNINDEX"; curl -sS -m 20 "https://dchart-api.vndirect.com.vn/dchart/history?resolution=D&symbol=VNINDEX&from=$((NOW-86400*10))&to=$NOW" | head -c 300; echo
echo "=== ratios"; curl -sS -m 25 "https://api-finfo.vndirect.com.vn/v4/ratios/latest?filter=itemCode:51003,51006,51012,51016,51021,52001,52002,51007,51020&where=code:FPT&order=reportDate&fields=itemCode,itemName,value,reportDate" ; echo
echo "=== ratios multi"; curl -sS -m 25 "https://api-finfo.vndirect.com.vn/v4/ratios/latest?filter=itemCode:51006,51012&where=code:FPT,VNM,HPG&order=reportDate&fields=code,itemCode,value" ; echo
echo "=== VPS hnx30"; curl -sS -m 20 "https://bgapidatafeed.vps.com.vn/getlistckindex/HNX30"; echo
echo "=== VPS index"; curl -sS -m 20 "https://bgapidatafeed.vps.com.vn/getlistindexdetail/10,11,02,03" | head -c 600; echo
